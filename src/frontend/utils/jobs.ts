

import { authFetch } from "@/utils/auth";

export type JobSkill = {
	jobId: number;
	skillId: number;
	isRequired: boolean;
	importance: number | null;
	skill: {
		id: number;
		name: string;
	};
};

export type Job = {
	id: number;
	title: string;
	description: string | null;
	location: string | null;
	employmentType: string | null;
	workArrangement: "HYBRID" | "ON_SITE" | "REMOTE" | null;
	salaryMin: number | null;
	salaryMax: number | null;
	publishedAt: string | null;
	deadline: string | null;
	createdAt: string;
};

type JobsResponse = { items: Job[]; total: number; page: number; limit: number };

export async function getJobs(): Promise<Job[]> {
	const jobs: Job[] = [];
	let page = 1;

	while (true) {
		const res = await fetch(`/api/ats/jobs?page=${page}&limit=100`);

		if (!res.ok) {
			const body = await res.json().catch(() => null);
			throw new Error(body?.message ?? `Request failed (${res.status})`);
		}

		const data: JobsResponse = await res.json();
		jobs.push(...data.items);

		if (data.items.length === 0 || jobs.length >= data.total) break;
		page++;
	}

	return jobs;
}

export async function getJobSkills(jobId: number): Promise<JobSkill[]> {
	const res = await authFetch(`/api/ats/jobs/${jobId}/skills`);
	if (!res.ok) return [];
	const data = await res.json();
	return Array.isArray(data) ? data : [];
}

export const workArrangementLabels = { HYBRID: "Hybrid", ON_SITE: "On-site", REMOTE: "Remote" } as const;

export function formatEmploymentType(type: string): string {
	const text = type.replace(/_/g, " ").toLowerCase();
	return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatSalary(min: number | null, max: number | null): string {
	const k = (n: number) => `${n / 1000}k`;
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