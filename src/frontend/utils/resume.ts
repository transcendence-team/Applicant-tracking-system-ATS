import { authFetch } from "@/utils/auth";

export type Resume = {
	id: number;
	userId: string;
	originalFilename: string;
	uploadedAt: string;
	fileSize?: number;
};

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

export async function uploadResume(file: File): Promise<Resume> {
	const body = new FormData();
	body.append("file", file);
	const res = await authFetch("/api/ats/resumes", { method: "POST", body });
	if (!res.ok) throw new Error(await errorMessage(res, "Upload failed"));
	const data = await res.json();
	return data.resume ?? data;
}

export async function downloadResume(resume: Resume): Promise<void> {
	const res = await authFetch(`/api/ats/resumes/${resume.id}/download?download=1`);
	if (!res.ok) throw new Error(await errorMessage(res, "Download failed"));

	const url = URL.createObjectURL(await res.blob());
	const a = document.createElement("a");
	a.href = url;
	a.download = resume.originalFilename;
	a.click();
	URL.revokeObjectURL(url);
}