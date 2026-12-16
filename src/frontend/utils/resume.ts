import { authFetch, clearToken, getToken, refreshAccessToken } from "@/utils/auth";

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

type UploadAttemptResult = {
	status: number;
	resume?: Resume;
	message?: string;
};

function sendResumeUpload(
	file: File,
	token: string | null,
	onProgress?: (percent: number) => void,
): Promise<UploadAttemptResult> {
	return new Promise((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		const body = new FormData();
		body.append("file", file);

		xhr.open("POST", "/api/ats/resumes");
		if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

		xhr.upload.onprogress = (event) => {
			if (event.lengthComputable && onProgress) {
				onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
			}
		};

		xhr.onload = () => {
			let data: { resume?: Resume; message?: string } | null = null;
			try {
				data = JSON.parse(xhr.responseText);
			} catch {
				data = null;
			}
			resolve({
				status: xhr.status,
				resume: (data?.resume ?? data) as Resume | undefined,
				message: data?.message,
			});
		};

		xhr.onerror = () => reject(new Error("Network error while uploading resume."));
		xhr.onabort = () => reject(new Error("Upload cancelled."));
		xhr.send(body);
	});
}

export async function uploadResume(file: File, onProgress?: (percent: number) => void): Promise<Resume> {
	const validationError = validateResumeFile(file);
	if (validationError) throw new Error(validationError);

	let token = getToken();
	if (!token) {
		token = await refreshAccessToken();
	}

	let result = await sendResumeUpload(file, token, onProgress);

	if (result.status === 401) {
		const refreshedToken = await refreshAccessToken();
		if (refreshedToken) {
			onProgress?.(0);
			result = await sendResumeUpload(file, refreshedToken, onProgress);
		}
	}

	if (result.status === 401) {
		clearToken();
		window.location.replace("/login");
		throw new Error("Session expired.");
	}

	if (result.status >= 200 && result.status < 300 && result.resume) {
		onProgress?.(100);
		return result.resume;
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