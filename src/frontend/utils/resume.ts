import { authFetch } from "@/utils/auth";
import { authUploadFile } from "@/utils/upload";

export const MAX_RESUME_BYTES = 10 * 1024 * 1024;

export type Resume = {
	id: number;
	userId: string;
	originalFilename: string;
	uploadedAt: string;
	fileSize?: number;
};

export function validateResumeFile(file: File): string | null {
	if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== "application/pdf")) {
		return "Only PDF files (.pdf) are allowed.";
	}
	if (file.size === 0) {
		return "The selected PDF file is empty.";
	}
	if (file.size > MAX_RESUME_BYTES) {
		return "PDF must be at most 10 MB.";
	}
	return null;
}

async function errorMessage(res: Response, fallback: string): Promise<string> {
	const body = await res.json().catch(() => null);
	return body?.message ?? `${fallback} (${res.status})`;
}

export async function getResumes(): Promise<Resume[]> {
	const res = await authFetch("/api/ats/resumes");
	if (!res.ok) throw new Error(await errorMessage(res, "Could not load resumes"));
	const data = await res.json();
	return Array.isArray(data) ? data : data.items ?? [];
}

export async function uploadResume(file: File, onProgress?: (percent: number) => void): Promise<Resume> {
	const validationError = validateResumeFile(file);
	if (validationError) throw new Error(validationError);

	const result = await authUploadFile<{ resume?: Resume } & Partial<Resume>>({
		url: "/api/ats/resumes",
		file,
		networkErrorMessage: "Network error while uploading resume.",
		onProgress,
	});

	const resume = result.data?.resume ?? (result.data as Resume | null);
	if (resume && typeof resume.id === "number") {
		return resume;
	}

	throw new Error(result.message ?? `Upload failed (${result.status})`);
}

export async function downloadResume(resume: Resume): Promise<void> {
	const blob = await fetchResumePdf(resume.id, true);
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = resume.originalFilename;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function fetchResumePdf(resumeId: number, download = false): Promise<Blob> {
	const res = await authFetch(
		`/api/ats/resumes/${resumeId}/download${download ? "?download=1" : ""}`
	);
	if (!res.ok) throw new Error(await errorMessage(res, "Could not load resume PDF"));
	return res.blob();
}

export async function deleteResume(resumeId: number): Promise<void> {
	const res = await authFetch(`/api/ats/resumes/${resumeId}`, { method: "DELETE" });
	if (!res.ok) throw new Error(await errorMessage(res, "Could not delete resume"));
}
