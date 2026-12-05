import { ApiError, apiFetch, getToken } from "@/utils/api";
import type {
	AnalysisStatus,
	JobStatus,
	Recommendation,
	SkillMatchType,
} from "@/hooks/useSocket";

export type ApplicationStatusItem = {
	id: number;
	name: string;
	position: number;
	isTerminal: boolean;
};

export type UploadedResume = {
	id: number;
	userId?: string;
	originalFilename: string;
	uploadedAt: string;
};

export type AiSkillMatchItem = {
	id?: number;
	skillId: number;
	matchType: SkillMatchType;
	skill?: { id: number; name: string };
	skillName?: string;
};

export type AiAnalysisItem = {
	id?: number;
	applicationId?: number;
	analysisStatus: AnalysisStatus;
	matchScore: number | string | null;
	recommendation: Recommendation | null;
	summary: string | null;
	completedAt?: string | null;
	skillMatches?: AiSkillMatchItem[];
};

export type ApplicationItem = {
	id: number;
	jobId: number;
	userId: string;
	resumeId: number | null;
	statusId: number;
	coverLetter: string | null;
	version: number;
	appliedAt: string;
	updatedAt: string;
	status: ApplicationStatusItem;
	job: {
		id: number;
		title: string;
		location: string | null;
		employmentType: string | null;
		status: JobStatus;
	};
	resume: {
		id: number;
		originalFilename: string;
		uploadedAt: string;
	} | null;
	aiAnalyses?: AiAnalysisItem[];
};

export type ApplicationHistoryItem = {
	id: number;
	fromStatusId: number | null;
	toStatusId: number;
	changedAt: string;
	changedBy?: string | null;
	comment?: string | null;
};

export type ApplicationDetail = ApplicationItem & {
	history: ApplicationHistoryItem[];
};

export type ApplicationsPageResponse = {
	items: ApplicationItem[];
	total: number;
	page: number;
	limit: number;
};

const RESUME_CACHE_PREFIX = "ats_resumes_";

export function getCachedResumes(userId: string): UploadedResume[] {
	if (typeof window === "undefined") return [];
	try {
		const raw = window.localStorage.getItem(`${RESUME_CACHE_PREFIX}${userId}`);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

export function rememberUploadedResume(userId: string, resume: UploadedResume): void {
	if (typeof window === "undefined") return;
	try {
		const existing = getCachedResumes(userId).filter((r) => r.id !== resume.id);
		const next = [resume, ...existing].slice(0, 10);
		window.localStorage.setItem(`${RESUME_CACHE_PREFIX}${userId}`, JSON.stringify(next));
	} catch {
		// Ignore storage quota errors
	}
}

export async function uploadResumePdf(file: File): Promise<UploadedResume> {
	const form = new FormData();
	form.append("file", file);
	const res = await apiFetch<{ resume: UploadedResume }>("/api/ats/resumes", {
		method: "POST",
		body: form,
	});
	return res.resume;
}

export async function fetchMyResumes(): Promise<UploadedResume[]> {
	const res = await apiFetch<{ items: UploadedResume[] }>("/api/ats/resumes");
	return res.items;
}

export async function openOrDownloadResume(
	resumeId: number,
	filename: string,
	download = false
): Promise<void> {
	const token = getToken();
	const res = await fetch(
		`/api/ats/resumes/${resumeId}/download${download ? "?download=1" : ""}`,
		{
			headers: token ? { Authorization: `Bearer ${token}` } : undefined,
		}
	);
	if (!res.ok) {
		const data = await res.json().catch(() => null);
		throw new ApiError(
			res.status,
			data?.error ?? "DOWNLOAD_FAILED",
			data?.message ?? "Could not load resume PDF."
		);
	}
	const blob = await res.blob();
	const url = URL.createObjectURL(blob);
	if (download) {
		const a = document.createElement("a");
		a.href = url;
		a.download = filename || `resume-${resumeId}.pdf`;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	} else {
		window.open(url, "_blank", "noopener,noreferrer");
		setTimeout(() => URL.revokeObjectURL(url), 60_000);
	}
}

export async function reanalyzeApplication(applicationId: number): Promise<AiAnalysisItem> {
	return apiFetch<AiAnalysisItem>(`/api/ats/applications/${applicationId}/reanalyze`, {
		method: "POST",
	});
}

export async function fetchStatuses(): Promise<ApplicationStatusItem[]> {
	return apiFetch<ApplicationStatusItem[]>("/api/ats/statuses");
}

export async function fetchAllApplications(params?: {
	jobId?: number;
	statusId?: number;
}): Promise<ApplicationItem[]> {
	const all: ApplicationItem[] = [];
	let page = 1;

	while (true) {
		const qs = new URLSearchParams({ page: String(page), limit: "100" });
		if (params?.jobId) qs.set("jobId", String(params.jobId));
		if (params?.statusId) qs.set("statusId", String(params.statusId));

		const data = await apiFetch<ApplicationsPageResponse>(
			`/api/ats/applications?${qs.toString()}`
		);
		all.push(...data.items);
		if (data.items.length === 0 || all.length >= data.total) break;
		page++;
	}

	return all;
}

export async function fetchApplicationById(id: number): Promise<ApplicationDetail> {
	return apiFetch<ApplicationDetail>(`/api/ats/applications/${id}`);
}

export async function submitApplication(input: {
	jobId: number;
	resumeId: number;
	coverLetter?: string;
}): Promise<ApplicationItem> {
	return apiFetch<ApplicationItem>("/api/ats/applications", {
		method: "POST",
		body: JSON.stringify(input),
	});
}

export async function withdrawApplication(
	id: number,
	version: number
): Promise<ApplicationItem> {
	return apiFetch<ApplicationItem>(`/api/ats/applications/${id}/withdraw`, {
		method: "POST",
		body: JSON.stringify({ version }),
	});
}

export async function moveApplicationStatus(
	id: number,
	input: { statusId: number; version: number; comment?: string }
): Promise<ApplicationItem> {
	return apiFetch<ApplicationItem>(`/api/ats/applications/${id}/status`, {
		method: "PATCH",
		body: JSON.stringify(input),
	});
}

export function statusBadgeStyle(statusName: string): string {
	switch (statusName) {
		case "Applied":
			return "bg-blue-100 text-blue-800 border-blue-200";
		case "Screening":
			return "bg-indigo-100 text-indigo-800 border-indigo-200";
		case "Interview":
			return "bg-amber-100 text-amber-800 border-amber-200";
		case "Offer":
			return "bg-purple-100 text-purple-800 border-purple-200";
		case "Hired":
			return "bg-emerald-100 text-emerald-800 border-emerald-200";
		case "Rejected":
			return "bg-red-100 text-red-800 border-red-200";
		case "Withdrawn":
			return "bg-neutral-200 text-neutral-700 border-neutral-300";
		default:
			return "bg-neutral-100 text-neutral-800 border-neutral-200";
	}
}
