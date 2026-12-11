import { authFetch, clearToken, getToken } from "@/utils/auth";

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

export function uploadResume(file: File, onProgress?: (percent: number) => void): Promise<Resume> {
	const validationError = validateResumeFile(file);
	if (validationError) return Promise.reject(new Error(validationError));

	return new Promise((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		const body = new FormData();
		body.append("file", file);

		xhr.open("POST", "/api/ats/resumes");
		const token = getToken();
		if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

		xhr.upload.onprogress = (event) => {
			if (event.lengthComputable && onProgress) {
				onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
			}
		};

		xhr.onload = () => {
			if (xhr.status === 401) {
				clearToken();
				window.location.href = "/login";
				reject(new Error("Session expired."));
				return;
			}
			let data: { resume?: Resume; message?: string } | null = null;
			try {
				data = JSON.parse(xhr.responseText);
			} catch {
				data = null;
			}
			if (xhr.status >= 200 && xhr.status < 300) {
				onProgress?.(100);
				resolve((data?.resume ?? data) as Resume);
			} else {
				reject(new Error(data?.message ?? `Upload failed (${xhr.status})`));
			}
		};

		xhr.onerror = () => reject(new Error("Network error while uploading resume."));
		xhr.onabort = () => reject(new Error("Upload cancelled."));
		xhr.send(body);
	});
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