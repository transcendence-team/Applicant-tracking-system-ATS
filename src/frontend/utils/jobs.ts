import { ApiError, apiFetch } from "@/utils/api";
import type { JobStatus } from "@/hooks/useSocket";

export type EmploymentType =
	| "FULL_TIME"
	| "PART_TIME"
	| "CONTRACT"
	| "INTERNSHIP"
	| "FREELANCE";

export type Skill = {
	id: number;
	name: string;
};

export type JobSkill = {
	jobId: number;
	skillId: number;
	isRequired: boolean;
	importance: number | null;
	skill: Skill;
};

export type Job = {
	id: number;
	createdBy?: string;
	title: string;
	description: string | null;
	location: string | null;
	employmentType: EmploymentType | string | null;
	workArrangement: "HYBRID" | "ON_SITE" | "REMOTE" | null;
	status?: JobStatus;
	salaryMin: number | null;
	salaryMax: number | null;
	publishedAt: string | null;
	deadline: string | null;
	createdAt: string;
	updatedAt?: string;
};

export type DraftSkill = { name: string; isRequired: boolean };

export type JobPayload = {
	title?: string;
	description?: string | null;
	location?: string | null;
	employmentType?: EmploymentType | null;
	workArrangement?: Job["workArrangement"];
	status?: JobStatus;
	salaryMin?: number | null;
	salaryMax?: number | null;
	publishedAt?: string | null;
	deadline?: string | null;
};

export const EMPLOYMENT_TYPES: EmploymentType[] = [
	"FULL_TIME",
	"PART_TIME",
	"CONTRACT",
	"INTERNSHIP",
	"FREELANCE",
];

export const JOB_STATUSES: JobStatus[] = ["DRAFT", "OPEN", "CLOSED", "ARCHIVED"];

export type JobsPageResponse = {
	items: Job[];
	total: number;
	page: number;
	limit: number;
	totalPages: number;
};

export async function getJobsPage(
	params: URLSearchParams,
	options?: { auth?: boolean },
): Promise<JobsPageResponse> {
	const query = new URLSearchParams(params);
	if (!query.has("limit")) query.set("limit", "12");
	if (!query.has("sortBy")) query.set("sortBy", "createdAt");
	if (!query.has("order")) query.set("order", "desc");
	const from = query.get("dateFrom");
	const to = query.get("dateTo");
	if (!from && !to) {
		return apiFetch<JobsPageResponse>(`/api/ats/jobs?${query}`, { auth: options?.auth ?? false });
	}

	// The API filters by creation date, not publication date. Filter before slicing the requested page.
	query.delete("dateFrom");
	query.delete("dateTo");
	const page = Math.max(1, Number(query.get("page")) || 1);
	const limit = Number(query.get("limit"));
	const start = from ? Date.parse(from) : -Infinity;
	const end = to ? Date.parse(to) + (to.length === 10 ? 86_400_000 - 1 : 0) : Infinity;
	const jobs = await getJobs(options, query);
	const matches = jobs.filter((job) => {
		const posted = Date.parse(job.publishedAt ?? job.createdAt);
		return posted >= start && posted <= end;
	});
	return {
		items: matches.slice((page - 1) * limit, page * limit),
		total: matches.length, page, limit, totalPages: Math.ceil(matches.length / limit),
	};
}

export async function getJobs(options?: { auth?: boolean }, params?: URLSearchParams): Promise<Job[]> {
	const jobs: Job[] = [];
	const query = new URLSearchParams(params);
	query.set("limit", "100");
	for (let page = 1; ; page++) {
		query.set("page", String(page));
		const data = await apiFetch<JobsPageResponse>(`/api/ats/jobs?${query}`, { auth: options?.auth ?? false });
		jobs.push(...data.items);
		if (data.items.length === 0 || jobs.length >= data.total) return jobs;
	}
}

export async function getJobById(id: number, options?: { auth?: boolean }): Promise<Job> {
	return apiFetch<Job>(`/api/ats/jobs/${id}`, { auth: options?.auth ?? true });
}

export async function createJob(payload: JobPayload): Promise<Job> {
	return apiFetch<Job>("/api/ats/jobs", {
		method: "POST",
		body: JSON.stringify(payload),
	});
}

export async function updateJob(id: number, payload: JobPayload): Promise<Job> {
	return apiFetch<Job>(`/api/ats/jobs/${id}`, {
		method: "PATCH",
		body: JSON.stringify(payload),
	});
}

export async function deleteJob(id: number): Promise<void> {
	return apiFetch<void>(`/api/ats/jobs/${id}`, { method: "DELETE" });
}

export async function getJobSkills(jobId: number): Promise<JobSkill[]> {
	const data = await apiFetch<JobSkill[]>(`/api/ats/jobs/${jobId}/skills`);
	if (!Array.isArray(data)) throw new Error("Could not load job skills.");
	return data;
}

type SkillsResponse = { items: Skill[]; total: number; page: number; limit: number };

export async function getSkills(): Promise<Skill[]> {
	const skills: Skill[] = [];
	let page = 1;

	while (true) {
		const data = await apiFetch<SkillsResponse>(`/api/ats/skills?page=${page}&limit=100`);
		skills.push(...data.items);
		if (data.items.length === 0 || skills.length >= data.total) break;
		page++;
	}

	return skills;
}

async function resolveSkill(name: string, catalog: Skill[]): Promise<Skill> {
	const matches = (skill: Skill) => skill.name.toLowerCase() === name.toLowerCase();
	const existing = catalog.find(matches);
	if (existing) return existing;
	try {
		return await apiFetch<Skill>("/api/ats/skills", { method: "POST", body: JSON.stringify({ name }) });
	} catch (err) {
		if (err instanceof ApiError && err.code === "SKILL_EXISTS") {
			const created = (await getSkills()).find(matches);
			if (created) return created;
		}
		throw err;
	}
}

export async function saveJobSkills(jobId: number, original: JobSkill[], draft: DraftSkill[], catalog: Skill[]) {
	const path = `/api/ats/jobs/${jobId}/skills`;
	const remaining = new Map(original.map((item) => [item.skill.name.toLowerCase(), item]));
	// Add or update before removing anything. The API locks the job for each write.
	for (const { name, isRequired } of draft) {
		const key = name.toLowerCase();
		const saved = remaining.get(key);
		remaining.delete(key);
		if (saved) {
			if (saved.isRequired !== isRequired) {
				await apiFetch(`${path}/${saved.skillId}`, { method: "PATCH", body: JSON.stringify({ isRequired }) });
			}
		} else {
			const skill = await resolveSkill(name, catalog);
			await apiFetch(path, { method: "POST", body: JSON.stringify({ skillId: skill.id, isRequired }) });
		}
	}
	for (const { skillId } of remaining.values()) {
		await apiFetch(`${path}/${skillId}`, { method: "DELETE" });
	}
}

export const workArrangementLabels = { HYBRID: "Hybrid", ON_SITE: "On-site", REMOTE: "Remote" } as const;

export const POSTED_DATE_PRESETS = [
	{ value: "24h", label: "Last 24 hours", days: 1 },
	{ value: "7d", label: "Last 7 days", days: 7 },
	{ value: "30d", label: "Last 30 days", days: 30 },
] as const;

export function getPostedDateFrom(preset: string | null): string | null {
	const match = POSTED_DATE_PRESETS.find((item) => item.value === preset);
	if (!match) return null;
	return new Date(Date.now() - match.days * 86_400_000).toISOString();
}

export function formatEmploymentType(type: string): string {
	const text = type.replace(/_/g, " ").toLowerCase();
	return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatSalary(min: number | null, max: number | null): string {
	const k = (n: number) => {
		if (n === 0) return "0";
		if (n < 1000) return `${n}`;
		return `${Math.round((n / 1000) * 10) / 10}k`;
	};
	if (min != null && max != null) return `${k(min)}-${k(max)} MAD`;
	if (min != null) return `From ${k(min)} MAD`;
	if (max != null) return `Up to ${k(max)} MAD`;
	return "Salary not specified";
}

export function formatPostedDate(job: Job): string {
	const date = new Date(job.publishedAt ?? job.createdAt);
	const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
	if (days <= 0) return "Today";
	if (days === 1) return "1 day ago";
	if (days < 30) return `${days} days ago`;
	return date.toLocaleDateString();
}
