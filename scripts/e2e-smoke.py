#!/usr/bin/env python3
"""
Multi-container E2E smoke test through NGINX (https://localhost).

Verifies cross-service invariants that isolated per-service CI cannot catch:
  1. NGINX blocks external access to /internal/ routes (404).
  2. Auth + ATS + NGINX end-to-end flows (register, login, job create, resume/avatar upload, apply).
  3. Shared-volume UID/permissions: ai-worker (appuser) can open and extract text from
     a 0600 resume PDF written by ats-api (node).
  4. Account self-deletion (DELETE /api/auth/me) and admin-deletion (DELETE /api/auth/users/{id})
     succeed end-to-end across NGINX -> auth-api -> ats-api -> MongoDB, PostgreSQL, and disk.
"""

import json
import ssl
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.request
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://localhost"
CTX = ssl._create_unverified_context()


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    with (ROOT / ".env").open() as handle:
        for line in handle:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                env[key.strip()] = value.strip()
    return env


def http_req(method: str, path: str, body=None, token: str | None = None, headers: dict | None = None):
    hdrs = dict(headers or {})
    if token:
        hdrs["Authorization"] = f"Bearer {token}"
    data = None
    if isinstance(body, (dict, list)):
        data = json.dumps(body).encode()
        hdrs.setdefault("Content-Type", "application/json")
    elif isinstance(body, bytes):
        data = body
    request = urllib.request.Request(BASE + path, data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(request, context=CTX, timeout=20) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                parsed = json.loads(raw)
            except Exception:
                parsed = raw
            return resp.status, dict(resp.headers), parsed
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = raw
        return err.code, dict(err.headers), parsed


def multipart_file(field: str, filename: str, content_type: str, content: bytes) -> tuple[bytes, str]:
    boundary = "----ATSE2ESmokeBoundary"
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="{field}"; filename="{filename}"\r\n'
        f"Content-Type: {content_type}\r\n\r\n"
    ).encode() + content + f"\r\n--{boundary}--\r\n".encode()
    return body, f"multipart/form-data; boundary={boundary}"


def make_text_pdf(text: str) -> bytes:
    """Build a valid PDF 1.4 containing extractable Helvetica text and accurate xref offsets."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET\n".encode("latin1")
    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        f"5 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("latin1") + stream + b"endstream\nendobj\n",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objects) + 1}\n".encode("latin1"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("latin1"))
    out.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin1")
    )
    return bytes(out)


def make_minimal_png() -> bytes:
    def chunk(ctype: bytes, data: bytes) -> bytes:
        c = ctype + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", 2, 2, 8, 2, 0, 0, 0)
    raw = b"".join(b"\x00" + b"\xff\x00\x00" * 2 for _ in range(2))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


def compose_exec(*args: str) -> str:
    return subprocess.check_output(["docker", "compose", "exec", "-T", *args], cwd=ROOT, text=True).strip()


def wait_for_stack(env: dict[str, str], timeout_s: int = 120) -> str:
    deadline = time.time() + timeout_s
    last_err = ""
    while time.time() < deadline:
        try:
            st_ats, _, _ = http_req("GET", "/api/ats/health")
            st_auth, _, login_body = http_req(
                "POST",
                "/api/auth/login",
                {"email": env["ADMIN_EMAIL"], "password": env["ADMIN_PASSWORD"]},
            )
            ai_ok = compose_exec(
                "ai-worker",
                "python3",
                "-c",
                "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=5).status)",
            )
            if st_ats == 200 and st_auth == 200 and ai_ok == "200":
                return login_body["accessToken"]
            last_err = f"ats={st_ats}, auth={st_auth}, ai={ai_ok}"
        except Exception as exc:
            last_err = str(exc)
        time.sleep(2)
    raise RuntimeError(f"Stack did not become ready within {timeout_s}s: {last_err}")


def main() -> None:
    env = load_env()
    psql = lambda q: compose_exec("ats_db", "psql", "-U", env["DB_USER"], "-d", env["DB_NAME"], "-t", "-A", "-c", q)
    mongo = lambda js: compose_exec(
        "auth_db",
        "mongosh",
        "-u",
        env["AUTH_DB_USER"],
        "-p",
        env["AUTH_DB_PASS"],
        "--authenticationDatabase",
        "admin",
        env["AUTH_DB_NAME"],
        "--quiet",
        "--eval",
        js,
    )
    ats_file_exists = lambda rel: compose_exec(
        "ats-api", "sh", "-c", f'test -f "/resume-uploads/{rel}" && echo EXISTS || echo MISSING'
    )

    print("1. Waiting for services via NGINX...")
    admin_token = wait_for_stack(env)
    print("   All services healthy and admin logged in.")

    print("2. Verifying NGINX blocks external /internal/ ingress...")
    st, _, _ = http_req("DELETE", "/internal/users/00000000-0000-0000-0000-000000000000")
    assert st == 404, f"Expected 404 for external /internal/ request, got {st}"
    print("   PASS: DELETE /internal/users/... -> 404")

    ts = int(time.time())
    applicant_email = f"ci.applicant.{ts}@example.com"
    applicant_pw = "CiTestPass123!"
    hr_email = f"ci.hr.{ts}@example.com"
    hr_pw = "CiHrPass123!"

    st, _, job_res = http_req(
        "POST",
        "/api/ats/jobs",
        {
            "title": f"CI Smoke Job {ts}",
            "description": "Temporary E2E smoke test job",
            "workArrangement": "REMOTE",
            "employmentType": "FULL_TIME",
            "location": "Remote",
            "status": "OPEN",
        },
        token=admin_token,
    )
    assert st in (200, 201), f"Create job failed: {st} {job_res}"
    job_id = job_res["job"]["id"] if "job" in job_res else job_res["id"]
    audit_ids: list[str] = []
    activity_ids: list[str] = []

    try:
        print("3. Registering applicant, uploading 0600 PDF + avatar, and applying via NGINX...")
        st, _, reg = http_req(
            "POST",
            "/api/auth/register",
            {"firstName": "CI", "lastName": "Smoke", "email": applicant_email, "password": applicant_pw},
        )
        assert st == 201, f"Register failed: {st} {reg}"

        st, login_hdrs, login_res = http_req(
            "POST", "/api/auth/login", {"email": applicant_email, "password": applicant_pw}
        )
        assert st == 200, f"Applicant login failed: {st} {login_res}"
        user_token = login_res["accessToken"]
        refresh_cookie = login_hdrs.get("Set-Cookie", "").split(";")[0]

        st, _, me = http_req("GET", "/api/auth/me", token=user_token)
        assert st == 200, f"GET /api/auth/me failed: {st} {me}"
        user_id = me["id"]

        pdf_body, pdf_ct = multipart_file(
            "file", "ci_resume.pdf", "application/pdf", make_text_pdf("Alice CI Engineer Python Docker")
        )
        st, _, res_up = http_req("POST", "/api/ats/resumes", body=pdf_body, token=user_token, headers={"Content-Type": pdf_ct})
        assert st == 201, f"Resume upload failed: {st} {res_up}"
        resume_id = res_up["resume"]["id"]

        png_body, png_ct = multipart_file("file", "avatar.png", "image/png", make_minimal_png())
        st, _, av_up = http_req("POST", "/api/ats/avatars", body=png_body, token=user_token, headers={"Content-Type": png_ct})
        assert st in (200, 201, 204), f"Avatar upload failed: {st} {av_up}"

        st, _, app_res = http_req(
            "POST",
            "/api/ats/applications",
            {"jobId": job_id, "resumeId": resume_id, "coverLetter": "CI smoke test"},
            token=user_token,
        )
        assert st == 201, f"Application creation failed: {st} {app_res}"
        app_id = app_res["application"]["id"] if "application" in app_res else app_res["id"]

        storage_path = psql(f"SELECT storage_path FROM resumes WHERE id = {resume_id};")
        assert ats_file_exists(storage_path) == "EXISTS"
        assert ats_file_exists(f"avatars/{user_id.lower()}") == "EXISTS"

        print("4. Verifying ai-worker can read & extract text from ats-api's 0600 PDF...")
        extracted = compose_exec(
            "ai-worker",
            "python3",
            "-c",
            f"from pdfExtractor import extractPdf; print(extractPdf('/resume-uploads/{storage_path}'))",
        )
        assert "Alice CI Engineer" in extracted, f"Unexpected PDF extraction output: {extracted!r}"
        print("   PASS: ai-worker read and extracted shared 0600 PDF.")

        audit_ids = [x for x in psql(f"SELECT id FROM audit_logs WHERE user_id = '{user_id}';").splitlines() if x]
        activity_ids = [x for x in psql(f"SELECT id FROM activity_events WHERE user_id = '{user_id}';").splitlines() if x]

        print("5. Testing DELETE /api/auth/me cross-service cleanup via NGINX...")
        st, del_hdrs, del_body = http_req("DELETE", "/api/auth/me", {"password": applicant_pw}, token=user_token)
        assert st == 200, f"DELETE /api/auth/me failed: {st} {del_body}"
        assert "Max-Age=0" in del_hdrs.get("Set-Cookie", ""), "Expected refreshToken cookie cleared"

        st_ref, _, _ = http_req("POST", "/api/auth/refresh", headers={"Cookie": refresh_cookie})
        assert st_ref == 401, f"Expected 401 on revoked refresh cookie, got {st_ref}"

        assert mongo(f'db.users.countDocuments({{ _id: UUID("{user_id}") }})') == "0"
        assert mongo(f'db.auth_tokens.countDocuments({{ userId: UUID("{user_id}") }})') == "0"
        assert psql(f"SELECT count(*) FROM applications WHERE user_id = '{user_id}';") == "0"
        assert psql(f"SELECT count(*) FROM application_status_history WHERE application_id = {app_id};") == "0"
        assert psql(f"SELECT count(*) FROM resumes WHERE user_id = '{user_id}';") == "0"
        assert psql(f"SELECT count(*) FROM resume_extractions WHERE resume_id = {resume_id};") == "0"
        assert psql(f"SELECT count(*) FROM notifications WHERE user_id = '{user_id}';") == "0"
        assert psql(f"SELECT count(*) FROM notifications WHERE application_id = {app_id};") == "0"
        assert psql(f"SELECT count(*) FROM audit_logs WHERE user_id = '{user_id}';") == "0"
        assert psql(f"SELECT count(*) FROM activity_events WHERE user_id = '{user_id}';") == "0"
        if audit_ids:
            assert psql(f"SELECT count(*) FROM audit_logs WHERE id IN ({','.join(audit_ids)}) AND user_id IS NULL;") == str(len(audit_ids))
        if activity_ids:
            assert psql(f"SELECT count(*) FROM activity_events WHERE id IN ({','.join(activity_ids)}) AND user_id IS NULL;") == str(len(activity_ids))
        assert ats_file_exists(storage_path) == "MISSING"
        assert ats_file_exists(f"avatars/{user_id.lower()}") == "MISSING"
        print("   PASS: self-delete wiped auth_db, ats_db, and /resume-uploads files.")

        print("6. Testing admin-delete of HR user preserves created jobs...")
        st, _, _ = http_req(
            "POST",
            "/api/auth/create-user",
            {"firstName": "CI", "lastName": "Recruiter", "email": hr_email, "password": hr_pw, "role": "ROLE_HR"},
            token=admin_token,
        )
        assert st == 201
        st, _, hr_login = http_req("POST", "/api/auth/login", {"email": hr_email, "password": hr_pw})
        assert st == 200
        hr_token = hr_login["accessToken"]
        st, _, hr_me = http_req("GET", "/api/auth/me", token=hr_token)
        hr_id = hr_me["id"]

        st, _, hr_job_res = http_req(
            "POST",
            "/api/ats/jobs",
            {
                "title": f"CI HR Surviving Job {ts}",
                "description": "Must survive HR deletion",
                "workArrangement": "REMOTE",
                "employmentType": "FULL_TIME",
                "location": "Remote",
                "status": "OPEN",
            },
            token=hr_token,
        )
        assert st in (200, 201), f"HR job create failed: {st} {hr_job_res}"
        hr_job_id = hr_job_res["job"]["id"] if "job" in hr_job_res else hr_job_res["id"]

        try:
            st, _, del_hr = http_req("DELETE", f"/api/auth/users/{hr_id}", token=admin_token)
            assert st == 200, f"DELETE /api/auth/users/{hr_id} failed: {st} {del_hr}"
            assert mongo(f'db.users.countDocuments({{ _id: UUID("{hr_id}") }})') == "0"
            assert mongo(f'db.auth_tokens.countDocuments({{ userId: UUID("{hr_id}") }})') == "0"
            assert psql(f"SELECT count(*) FROM job_recruiters WHERE user_id = '{hr_id}';") == "0"
            assert psql(f"SELECT count(*) FROM jobs WHERE id = {hr_job_id} AND created_by = '{hr_id}';") == "1"
            print("   PASS: admin-delete cleaned HR user while preserving created job.")
        finally:
            http_req("DELETE", f"/api/ats/jobs/{hr_job_id}", token=admin_token)
    finally:
        http_req("DELETE", f"/api/ats/jobs/{job_id}", token=admin_token)
        if audit_ids:
            psql(f"DELETE FROM audit_logs WHERE id IN ({','.join(audit_ids)});")
        if activity_ids:
            psql(f"DELETE FROM activity_events WHERE id IN ({','.join(activity_ids)});")

    print("\nALL E2E SMOKE CHECKS PASSED!")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"\nE2E SMOKE FAILED: {exc}", file=sys.stderr)
        sys.exit(1)
