import { apiFetch } from "@/utils/api";
import type { JobStatus } from "@/hooks/useSocket";

export type EmploymentType =
	| "FULL_TIME"
	| "PART_TIME"
	| "CONTRACT"
	| "INTERNSHIP"
	| "FREELANCE";

export type Job = {
	id: number;
	createdBy?: string;
	title: string;
	description: string | null;
	location: string | null;
	employmentType: EmploymentType | string | null;
	status?: JobStatus;
	salaryMin: number | null;
	salaryMax: number | null;
	publishedAt: string | null;
	deadline: string | null;
	createdAt: string;
	updatedAt?: string;
};

export type JobPayload = {
	title?: string;
	description?: string | null;
	location?: string | null;
	employmentType?: EmploymentType | null;
	status?: JobStatus;
	salaryMin?: number | null;
	salaryMax?: number | null;
	publishedAt?: string | null;
	deadline?: string | null;
};

type JobsResponse = { items: Job[]; total: number; page: number; limit: number };

export const EMPLOYMENT_TYPES: EmploymentType[] = [
	"FULL_TIME",
	"PART_TIME",
	"CONTRACT",
	"INTERNSHIP",
	"FREELANCE",
];

export const JOB_STATUSES: JobStatus[] = ["DRAFT", "OPEN", "CLOSED", "ARCHIVED"];

export async function getJobs(options?: { auth?: boolean }): Promise<Job[]> {
	const jobs: Job[] = [];
	let page = 1;

	while (true) {
		const data = await apiFetch<JobsResponse>(`/api/ats/jobs?page=${page}&limit=100`, {
			auth: options?.auth ?? false,
		});
		jobs.push(...data.items);

		if (data.items.length === 0 || jobs.length >= data.total) break;
		page++;
	}

	return jobs;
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
	return apiFetch<void>(`/api/ats/jobs/${id}`, {
		method: "DELETE",
	});
}

export function formatEmploymentType(type: string): string {
	const text = type.replace(/_/g, " ").toLowerCase();
	return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatSalary(min: number | null, max: number | null): string {
	const k = (n: number) => {
		if (n === 0) return "0";
		if (n < 1000) return `${n}`;
		const val = Math.round((n / 1000) * 10) / 10;
		return `${val}k`;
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

export function jobStatusBadgeStyle(status?: JobStatus): string {
	switch (status) {
		case "OPEN":
			return "bg-emerald-100 text-emerald-800 border-emerald-200";
		case "DRAFT":
			return "bg-amber-100 text-amber-800 border-amber-200";
		case "CLOSED":
			return "bg-neutral-200 text-neutral-700 border-neutral-300";
		case "ARCHIVED":
			return "bg-purple-100 text-purple-800 border-purple-200";
		default:
			return "bg-neutral-100 text-neutral-700 border-neutral-200";
	}
}
