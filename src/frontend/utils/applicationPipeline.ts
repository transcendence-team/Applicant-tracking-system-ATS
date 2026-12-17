import { ApiError, apiFetch } from "@/utils/api";
import { authFetch } from "@/utils/auth";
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
	totalPages: number;
};

export async function fetchApplicationsPage(
	params: URLSearchParams,
): Promise<ApplicationsPageResponse> {
	const query = new URLSearchParams();
	for (const key of [
		"page",
		"limit",
		"q",
		"location",
		"employmentType",
		"workArrangement",
		"salaryMin",
		"salaryMax",
		"jobId",
		"statusId",
		"status",
		"recommendation",
		"dateFrom",
		"dateTo",
		"sortBy",
		"order",
		"excludeStatus",
	]) {
		const value = params.get(key);
		if (value) query.set(key, value);
	}
	if (!query.has("limit")) query.set("limit", "25");
	if (!query.has("sortBy")) query.set("sortBy", "appliedAt");
	if (!query.has("order")) query.set("order", "desc");
	return apiFetch<ApplicationsPageResponse>(`/api/ats/applications?${query}`);
}

export async function openOrDownloadResume(
	resumeId: number,
	filename: string,
	download = false
): Promise<void> {
	const res = await authFetch(
		`/api/ats/resumes/${resumeId}/download${download ? "?download=1" : ""}`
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

export async function analyzeApplication(applicationId: number): Promise<AiAnalysisItem> {
	return apiFetch<AiAnalysisItem>(`/api/ats/applications/${applicationId}/analyze`, {
		method: "POST",
	});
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
			return "bg-primary-light text-primary-dark border-primary/20";
		case "Screening":
			return "bg-primary/15 text-primary-dark border-primary/30";
		case "Interview":
			return "bg-amber-100 text-amber-800 border-amber-200";
		case "Offer":
			return "bg-purple-100 text-purple-800 border-purple-200";
		case "Hired":
			return "bg-emerald-100 text-emerald-800 border-emerald-200";
		case "Rejected":
			return "bg-red-100 text-red-800 border-red-200";
		case "Withdrawn":
			return "bg-primary-dark/10 text-primary-dark/80 border-primary-dark/20";
		default:
			return "bg-primary-dark/5 text-primary-dark/80 border-primary-dark/15";
	}
}
