from datetime import date, datetime
import json
import logging
from typing import Any, Literal
from openai import BadRequestError
from pydantic import BaseModel, Field, model_validator

from aiEvaluation import get_cloud_client, get_llm_model
from prompts import (
    JOB_DRAFT_DESCRIPTION_SYSTEM_PROMPT,
    JOB_DRAFT_EXTRACTION_SYSTEM_PROMPT,
    JOB_DRAFT_SCHEMA_DESCRIPTIONS,
)

logger = logging.getLogger(__name__)

MAX_SALARY = 2_147_483_647


class JobDraftSkill(BaseModel):
    name: str = Field(description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["skill_name"])
    is_required: bool = Field(default=True, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["skill_required"])


class JobDraftFields(BaseModel):
    title: str | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["title"])
    location: str | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["location"])
    employment_type: Literal["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "FREELANCE"] | None = Field(
        default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["employment_type"]
    )
    work_arrangement: Literal["ON_SITE", "HYBRID", "REMOTE"] | None = Field(
        default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["work_arrangement"]
    )
    salary_min: int | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["salary_min"])
    salary_max: int | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["salary_max"])
    deadline: str | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["deadline"])
    skills: list[JobDraftSkill] | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["skills"])
    should_generate_description: bool = Field(
        default=False, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["should_generate_description"]
    )
    note: str | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["note"])

    @model_validator(mode="after")
    def clean_fields(self) -> "JobDraftFields":
        self.title = self.title.strip()[:250] or None if self.title else None
        self.location = self.location.strip()[:250] or None if self.location else None
        self.note = self.note.strip()[:300] or None if self.note else None

        if self.salary_min is not None and not (0 <= self.salary_min <= MAX_SALARY):
            self.salary_min = None
        if self.salary_max is not None and not (0 <= self.salary_max <= MAX_SALARY):
            self.salary_max = None
        if self.salary_min is not None and self.salary_max is not None and self.salary_min > self.salary_max:
            self.salary_min = self.salary_max = None

        if self.deadline:
            self.deadline = _normalize_deadline(self.deadline)

        if self.skills:
            seen: set[str] = set()
            deduped: list[JobDraftSkill] = []
            for skill in self.skills:
                name = skill.name.strip()[:100]
                if name and name.casefold() not in seen:
                    seen.add(name.casefold())
                    deduped.append(JobDraftSkill(name=name, is_required=skill.is_required))
            self.skills = deduped[:15] or None

        return self

    def to_frontend_fields(self) -> dict[str, Any]:
        return {
            "title": self.title,
            "location": self.location,
            "employmentType": self.employment_type,
            "workArrangement": self.work_arrangement,
            "salaryMin": self.salary_min,
            "salaryMax": self.salary_max,
            "deadline": self.deadline,
            "skills": (
                [{"name": s.name, "isRequired": s.is_required} for s in self.skills]
                if self.skills
                else None
            ),
        }


def _normalize_deadline(raw: str) -> str | None:
    text = raw.strip()
    try:
        if len(text) == 10:
            return f"{date.fromisoformat(text).isoformat()}T23:59"
        return datetime.fromisoformat(text.replace("Z", "+00:00")).strftime("%Y-%m-%dT%H:%M")
    except ValueError:
        return None


def _format_context(data: dict[str, Any] | None) -> str:
    if not data:
        return "None"
    lines = []
    for key, value in data.items():
        if isinstance(value, list) and value:
            lines.append(f"- {key}: {', '.join(str(v) for v in value)}")
        elif value is not None and str(value).strip():
            lines.append(f"- {key}: {str(value).strip()}")
    return "\n".join(lines) or "None"


async def extract_job_draft_fields(
    prompt: str,
    current_job: dict[str, Any] | None = None,
    available_skills: list[str] | None = None,
) -> JobDraftFields:
    json_schema = json.dumps(JobDraftFields.model_json_schema(), indent=2)
    system_prompt = JOB_DRAFT_EXTRACTION_SYSTEM_PROMPT.format(json_schema=json_schema)
    user_prompt = (
        f"Today's Date: {date.today().isoformat()}\n\n"
        f"=== CURRENT JOB FORM STATE ===\n{_format_context(current_job)}\n\n"
        f"=== AVAILABLE CATALOG SKILLS ===\n{', '.join((available_skills or [])[:200]) or 'None'}\n\n"
        f"=== HR PROMPT ===\n{prompt}"
    )

    client = get_cloud_client()
    model = get_llm_model()
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]

    try:
        response = await client.beta.chat.completions.parse(
            model=model,
            messages=messages,
            response_format=JobDraftFields,
            temperature=0.1,
        )
        if response.choices[0].message.parsed is not None:
            return response.choices[0].message.parsed
        logger.warning("Constrained decoding returned empty result; falling back to JSON mode.")
    except (BadRequestError, NotImplementedError) as exc:
        logger.warning("Constrained decoding not supported (%s); falling back to JSON mode.", exc)

    response = await client.chat.completions.create(
        model=model,
        messages=messages,
        response_format={"type": "json_object"},
        temperature=0.1,
    )
    return JobDraftFields.model_validate_json(response.choices[0].message.content or "{}")


async def open_job_description_stream(
    prompt: str,
    current_job: dict[str, Any] | None,
    extracted: JobDraftFields,
):
    merged = {**(current_job or {}), **{k: v for k, v in extracted.to_frontend_fields().items() if v is not None}}
    if isinstance(merged.get("skills"), list):
        merged["skills"] = [s["name"] if isinstance(s, dict) else s for s in merged["skills"]]
    context = {k: merged[k] for k in ("title", "employmentType", "workArrangement", "skills", "description") if k in merged}

    return await get_cloud_client().chat.completions.create(
        model=get_llm_model(),
        messages=[
            {"role": "system", "content": JOB_DRAFT_DESCRIPTION_SYSTEM_PROMPT},
            {"role": "user", "content": f"=== ROLE CONTEXT ===\n{_format_context(context)}\n\n=== HR PROMPT ===\n{prompt}"},
        ],
        stream=True,
        max_tokens=1024,
    )
