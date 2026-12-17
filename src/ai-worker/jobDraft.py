from datetime import date, datetime
import json
import logging
import re
from typing import Any, Literal
from openai import BadRequestError
from pydantic import BaseModel, Field, field_validator, model_validator

from aiEvaluation import get_cloud_client, get_llm_model
from prompts import (
    JOB_DRAFT_DESCRIPTION_SYSTEM_PROMPT,
    JOB_DRAFT_EXTRACTION_SYSTEM_PROMPT,
    JOB_DRAFT_SCHEMA_DESCRIPTIONS,
)

logger = logging.getLogger(__name__)

MAX_SALARY_INT = 2_147_483_647
MAX_SKILLS = 15
EmploymentType = Literal["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "FREELANCE"]
WorkArrangement = Literal["ON_SITE", "HYBRID", "REMOTE"]

_DATE_ONLY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_DATETIME_LOCAL_RE = re.compile(r"^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}")


def _clean_text(value: Any, max_len: int) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = value.replace("\x00", "").strip()
    if not cleaned:
        return None
    return cleaned[:max_len]


def _clean_salary(value: Any) -> int | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        num = int(round(value))
    elif isinstance(value, str):
        digits = value.strip().replace(",", "").replace(" ", "")
        if not digits or not re.fullmatch(r"\d+(\.\d+)?", digits):
            return None
        num = int(round(float(digits)))
    else:
        return None
    if num < 0 or num > MAX_SALARY_INT:
        return None
    return num


def _clean_deadline(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    raw = value.strip()
    if not raw:
        return None
    if _DATE_ONLY_RE.match(raw):
        try:
            parsed_date = date.fromisoformat(raw)
            return f"{parsed_date.isoformat()}T23:59"
        except ValueError:
            return None
    candidate = raw.replace(" ", "T", 1)
    if candidate.endswith("Z"):
        candidate = candidate[:-1] + "+00:00"
    try:
        parsed_dt = datetime.fromisoformat(candidate)
        return parsed_dt.strftime("%Y-%m-%dT%H:%M")
    except ValueError:
        if _DATETIME_LOCAL_RE.match(raw):
            try:
                parsed_dt = datetime.fromisoformat(raw[:16].replace(" ", "T"))
                return parsed_dt.strftime("%Y-%m-%dT%H:%M")
            except ValueError:
                return None
        return None


class JobDraftSkill(BaseModel):
    name: str = Field(description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["skill_name"])
    is_required: bool = Field(default=True, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["skill_required"])


class JobDraftFields(BaseModel):
    title: str | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["title"])
    location: str | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["location"])
    employment_type: EmploymentType | None = Field(
        default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["employment_type"]
    )
    work_arrangement: WorkArrangement | None = Field(
        default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["work_arrangement"]
    )
    salary_min: int | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["salary_min"])
    salary_max: int | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["salary_max"])
    deadline: str | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["deadline"])
    skills: list[JobDraftSkill] | None = Field(
        default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["skills"]
    )
    should_generate_description: bool = Field(
        default=False, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["should_generate_description"]
    )
    note: str | None = Field(default=None, description=JOB_DRAFT_SCHEMA_DESCRIPTIONS["note"])

    @field_validator("title", "location", mode="before")
    @classmethod
    def sanitize_short_text(cls, value: Any) -> str | None:
        return _clean_text(value, 250)

    @field_validator("note", mode="before")
    @classmethod
    def sanitize_note(cls, value: Any) -> str | None:
        return _clean_text(value, 300)

    @field_validator("employment_type", mode="before")
    @classmethod
    def sanitize_employment_type(cls, value: Any) -> str | None:
        if not isinstance(value, str):
            return None
        normalized = value.strip().upper().replace("-", "_").replace(" ", "_")
        if normalized in ("FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "FREELANCE"):
            return normalized
        return None

    @field_validator("work_arrangement", mode="before")
    @classmethod
    def sanitize_work_arrangement(cls, value: Any) -> str | None:
        if not isinstance(value, str):
            return None
        normalized = value.strip().upper().replace("-", "_").replace(" ", "_")
        if normalized == "ONSITE":
            normalized = "ON_SITE"
        if normalized in ("ON_SITE", "HYBRID", "REMOTE"):
            return normalized
        return None

    @field_validator("salary_min", "salary_max", mode="before")
    @classmethod
    def sanitize_salary(cls, value: Any) -> int | None:
        return _clean_salary(value)

    @field_validator("deadline", mode="before")
    @classmethod
    def sanitize_deadline(cls, value: Any) -> str | None:
        return _clean_deadline(value)

    @field_validator("skills", mode="before")
    @classmethod
    def sanitize_skills(cls, value: Any) -> list[dict[str, Any]] | None:
        if not isinstance(value, list):
            return None
        seen: set[str] = set()
        cleaned: list[dict[str, Any]] = []
        for item in value:
            if isinstance(item, JobDraftSkill):
                raw_name = item.name
                is_req = item.is_required
            elif isinstance(item, dict):
                raw_name = item.get("name")
                is_req = bool(item.get("is_required", item.get("isRequired", True)))
            elif isinstance(item, str):
                raw_name = item
                is_req = True
            else:
                continue
            name = _clean_text(raw_name, 100)
            if not name:
                continue
            key = name.casefold()
            if key in seen:
                continue
            seen.add(key)
            cleaned.append({"name": name, "is_required": is_req})
            if len(cleaned) >= MAX_SKILLS:
                break
        return cleaned or None

    @model_validator(mode="after")
    def validate_salary_range(self) -> "JobDraftFields":
        if (
            self.salary_min is not None
            and self.salary_max is not None
            and self.salary_min > self.salary_max
        ):
            self.salary_min = None
            self.salary_max = None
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
                [{"name": skill.name, "isRequired": skill.is_required} for skill in self.skills]
                if self.skills
                else None
            ),
        }


def _format_current_job(current_job: dict[str, Any] | None) -> str:
    if not current_job:
        return "None (creating a new empty job posting)"
    lines: list[str] = []
    field_labels = [
        ("title", "Title"),
        ("location", "Location"),
        ("employmentType", "Employment type"),
        ("workArrangement", "Work arrangement"),
        ("salaryMin", "Minimum salary (MAD)"),
        ("salaryMax", "Maximum salary (MAD)"),
        ("deadline", "Deadline"),
        ("description", "Current description"),
    ]
    for key, label in field_labels:
        value = current_job.get(key)
        if value is not None and str(value).strip():
            lines.append(f"- {label}: {str(value).strip()}")
    skills = current_job.get("skills")
    if isinstance(skills, list) and skills:
        skill_names = [str(s).strip() for s in skills if str(s).strip()]
        if skill_names:
            lines.append(f"- Current skills: {', '.join(skill_names)}")
    return "\n".join(lines) if lines else "None (creating a new empty job posting)"


def _merge_context_for_description(
    current_job: dict[str, Any] | None,
    extracted: JobDraftFields,
) -> dict[str, Any]:
    merged: dict[str, Any] = dict(current_job or {})
    updates = extracted.to_frontend_fields()
    for key, value in updates.items():
        if value is not None:
            if key == "skills":
                merged[key] = [
                    f"{s['name']} ({'required' if s['isRequired'] else 'preferred'})"
                    for s in value
                ]
            else:
                merged[key] = value
    return merged


async def extract_job_draft_fields(
    prompt: str,
    current_job: dict[str, Any] | None = None,
    available_skills: list[str] | None = None,
) -> JobDraftFields:
    json_schema = json.dumps(JobDraftFields.model_json_schema(), indent=2)
    system_prompt = JOB_DRAFT_EXTRACTION_SYSTEM_PROMPT.format(json_schema=json_schema)

    catalog_text = (
        ", ".join(available_skills[:200])
        if available_skills
        else "None provided"
    )
    user_prompt = (
        f"Today's Date: {date.today().isoformat()}\n\n"
        f"=== CURRENT JOB FORM STATE ===\n{_format_current_job(current_job)}\n\n"
        f"=== AVAILABLE CATALOG SKILLS ===\n{catalog_text}\n\n"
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
        parsed = response.choices[0].message.parsed
        if parsed is not None:
            return parsed
        logger.warning("Constrained decoding returned empty JobDraftFields; falling back to JSON mode.")
    except (BadRequestError, NotImplementedError) as exc:
        logger.warning("Constrained decoding not supported for JobDraftFields (%s); falling back to JSON mode.", exc)

    response = await client.chat.completions.create(
        model=model,
        messages=messages,
        response_format={"type": "json_object"},
        temperature=0.1,
    )
    raw_json = response.choices[0].message.content or "{}"
    return JobDraftFields.model_validate_json(raw_json)


async def open_job_description_stream(
    prompt: str,
    current_job: dict[str, Any] | None,
    extracted: JobDraftFields,
):
    resolved = _merge_context_for_description(current_job, extracted)
    description_context = {
        key: resolved[key]
        for key in ("title", "employmentType", "workArrangement", "skills", "description")
        if key in resolved
    }
    user_prompt = (
        f"=== RESOLVED ROLE CONTEXT ===\n{_format_current_job(description_context)}\n\n"
        f"=== HR PROMPT ===\n{prompt}"
    )
    return await get_cloud_client().chat.completions.create(
        model=get_llm_model(),
        messages=[
            {"role": "system", "content": JOB_DRAFT_DESCRIPTION_SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
        stream=True,
        max_tokens=1024,
    )
