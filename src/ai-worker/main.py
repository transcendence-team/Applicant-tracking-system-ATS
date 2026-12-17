import asyncio
import json
import math
from contextlib import asynccontextmanager
import os
from pathlib import Path
import time
import traceback
from typing import Any
from fastapi import FastAPI
from fastapi.responses import JSONResponse, StreamingResponse
from openai import RateLimitError
from prometheus_client import Counter, Histogram
from prometheus_fastapi_instrumentator import Instrumentator
from pydantic import BaseModel, Field
from pdfExtractor import extractPdf
from aiEvaluation import close_cloud_client, evaluate_candidate, get_cloud_client, get_llm_model
from jobDraft import extract_job_draft_fields, open_job_description_stream
from prompts import HR_ASSISTANT_SYSTEM_PROMPT


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    await close_cloud_client()


app = FastAPI(title="ATS AI Worker", lifespan=lifespan)

Instrumentator(excluded_handlers=["/metrics"]).instrument(
    app,
    latency_lowr_buckets=(0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 30.0, 60.0),
).expose(
    app, endpoint="/metrics", include_in_schema=False
)

AI_EVALUATIONS_TOTAL = Counter(
    "ai_evaluations_total",
    "Total candidate resume evaluations processed by outcome",
    ["status"],
)
for _eval_status in ("completed", "failed", "invalid_path", "empty_resume", "not_found", "busy"):
    AI_EVALUATIONS_TOTAL.labels(status=_eval_status)
AI_EVALUATION_DURATION = Histogram(
    "ai_evaluation_duration_seconds",
    "Time spent running LLM evaluation for a resume",
    buckets=(0.5, 1.0, 2.5, 5.0, 10.0, 20.0, 30.0, 60.0),
)

MAX_CONCURRENT_EVALUATIONS = int(os.getenv("MAX_CONCURRENT_EVALUATIONS", "10"))
evaluation_semaphore = asyncio.Semaphore(MAX_CONCURRENT_EVALUATIONS)
MAX_CONCURRENT_STREAMS = int(os.getenv("MAX_CONCURRENT_STREAMS", "10"))
stream_semaphore = asyncio.Semaphore(MAX_CONCURRENT_STREAMS)
# Max seconds a request may wait for a free slot before being rejected with 429.
QUEUE_TIMEOUT_SECONDS = float(os.getenv("QUEUE_TIMEOUT_SECONDS", "15"))


def busy_response() -> JSONResponse:
    return JSONResponse(
        status_code=429,
        headers={"Retry-After": str(max(1, math.ceil(QUEUE_TIMEOUT_SECONDS)))},
        content={
            "error": "AI_WORKER_BUSY",
            "message": "AI worker is at capacity. Try again shortly.",
        },
    )


@app.get("/health")
async def health_check():
    return {"status": "ok", "service": "ai-worker"}


class GenerationRequest(BaseModel):
    prompt: str


@app.post("/generate/stream")
async def generate_stream(data: GenerationRequest):
    if not data.prompt.strip() or len(data.prompt) > 4000 or "\x00" in data.prompt:
        return JSONResponse(
            status_code=400,
            content={
                "error": "INVALID_PROMPT",
                "message": "Prompt must contain between 1 and 4000 characters without null bytes.",
            },
        )
    try:
        await asyncio.wait_for(stream_semaphore.acquire(), QUEUE_TIMEOUT_SECONDS)
    except asyncio.TimeoutError:
        return busy_response()
    try:
        stream = await get_cloud_client().chat.completions.create(
            model=get_llm_model(),
            messages=[
                {"role": "system", "content": HR_ASSISTANT_SYSTEM_PROMPT},
                {"role": "user", "content": data.prompt},
            ],
            stream=True,
            max_tokens=1024,
        )
    except RateLimitError:
        stream_semaphore.release()
        return JSONResponse(
            status_code=429,
            content={
                "error": "RATE_LIMIT_EXCEEDED",
                "message": "AI provider rate limit exceeded. Try again later.",
            },
        )
    except Exception:
        stream_semaphore.release()
        return JSONResponse(
            status_code=502,
            content={
                "error": "AI_UNAVAILABLE",
                "message": "AI generation is currently unavailable.",
            },
        )

    async def events():
        try:
            async with stream:
                async for chunk in stream:
                    token = chunk.choices[0].delta.content if chunk.choices else None
                    if token:
                        yield "data: " + json.dumps({"token": token}) + "\n\n"
            yield "data: [DONE]\n\n"
        except Exception:
            yield 'data: {"error":"AI_STREAM_FAILED"}\n\n'
        finally:
            stream_semaphore.release()

    return StreamingResponse(events(), media_type="text/event-stream")


class JobDraftRequest(BaseModel):
    prompt: str
    current_job: dict[str, Any] | None = None
    available_skills: list[str] = Field(default_factory=list)


@app.post("/generate/job-draft/stream")
async def generate_job_draft_stream(data: JobDraftRequest):
    if not data.prompt.strip() or len(data.prompt) > 4000 or "\x00" in data.prompt:
        return JSONResponse(
            status_code=400,
            content={
                "error": "INVALID_PROMPT",
                "message": "Prompt must contain between 1 and 4000 characters without null bytes.",
            },
        )
    try:
        await asyncio.wait_for(stream_semaphore.acquire(), QUEUE_TIMEOUT_SECONDS)
    except asyncio.TimeoutError:
        return busy_response()
    try:
        extracted = await extract_job_draft_fields(
            prompt=data.prompt,
            current_job=data.current_job,
            available_skills=data.available_skills,
        )
    except RateLimitError:
        stream_semaphore.release()
        return JSONResponse(
            status_code=429,
            content={
                "error": "RATE_LIMIT_EXCEEDED",
                "message": "AI provider rate limit exceeded. Try again later.",
            },
        )
    except Exception:
        stream_semaphore.release()
        traceback.print_exc()
        return JSONResponse(
            status_code=502,
            content={
                "error": "AI_UNAVAILABLE",
                "message": "AI generation is currently unavailable.",
            },
        )

    async def events():
        try:
            fields_event = {
                "type": "fields",
                "fields": extracted.to_frontend_fields(),
                "shouldGenerateDescription": extracted.should_generate_description,
                "note": extracted.note,
            }
            yield "data: " + json.dumps(fields_event) + "\n\n"

            if extracted.should_generate_description:
                stream = await open_job_description_stream(
                    prompt=data.prompt,
                    current_job=data.current_job,
                    extracted=extracted,
                )
                async with stream:
                    async for chunk in stream:
                        token = chunk.choices[0].delta.content if chunk.choices else None
                        if token:
                            yield "data: " + json.dumps({"type": "description_token", "token": token}) + "\n\n"
            yield "data: [DONE]\n\n"
        except RateLimitError:
            yield "data: " + json.dumps({
                "error": "RATE_LIMIT_EXCEEDED",
                "message": "AI provider rate limit exceeded. Try again later.",
            }) + "\n\n"
        except Exception:
            traceback.print_exc()
            yield 'data: {"error":"AI_STREAM_FAILED"}\n\n'
        finally:
            stream_semaphore.release()

    return StreamingResponse(events(), media_type="text/event-stream")


class ParseRequest(BaseModel):
    application_id: int
    resume_id: int
    file_path: str
    job_id: int
    job_title: str
    job_description: str
    required_skills: list[str] = []


@app.post("/parse")
async def parse_resume(data: ParseRequest):
    try:
        file_path = Path(data.file_path).resolve()
        upload_dir = os.getenv("RESUME_UPLOAD_DIR")
        if upload_dir and not file_path.is_relative_to(Path(upload_dir).resolve()):
            AI_EVALUATIONS_TOTAL.labels(status="invalid_path").inc()
            return JSONResponse(
                status_code=400,
                content={"error": "INVALID_RESUME_PATH", "message": "Resume must be in shared storage."},
            )

        extracted_text = await asyncio.to_thread(extractPdf, str(file_path))

        if not extracted_text or not extracted_text.strip():
            AI_EVALUATIONS_TOTAL.labels(status="empty_resume").inc()
            return JSONResponse(
                status_code=422,
                content={
                    "error": "EMPTY_RESUME_TEXT",
                    "message": "No extractable text was found in the PDF resume.",
                },
            )

        try:
            await asyncio.wait_for(evaluation_semaphore.acquire(), QUEUE_TIMEOUT_SECONDS)
        except asyncio.TimeoutError:
            AI_EVALUATIONS_TOTAL.labels(status="busy").inc()
            return busy_response()
        try:
            start = time.perf_counter()
            evaluation = await evaluate_candidate(
                resume_text=extracted_text,
                job_title=data.job_title,
                job_description=data.job_description,
                required_skills=data.required_skills,
            )
            AI_EVALUATION_DURATION.observe(time.perf_counter() - start)
        finally:
            evaluation_semaphore.release()

        AI_EVALUATIONS_TOTAL.labels(status="completed").inc()
        return {
            "status": "COMPLETED",
            "application_id": data.application_id,
            "resume_id": data.resume_id,
            "job_title": data.job_title,
            "extracted_text": extracted_text.replace("\x00", ""),
            "evaluation": evaluation,
        }

    except FileNotFoundError:
        AI_EVALUATIONS_TOTAL.labels(status="not_found").inc()
        return JSONResponse(
            status_code=404,
            content={
                "error": "RESUME_NOT_FOUND",
                "message": f"Resume PDF not found at path: {data.file_path}",
            },
        )
    except Exception as exc:
        AI_EVALUATIONS_TOTAL.labels(status="failed").inc()
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={
                "error": type(exc).__name__,
                "message": str(exc),
            },
        )
