import { authFetch } from "@/utils/auth";
import type { Job } from "@/utils/jobs";

export type ApplicationOutcome = "pending" | "approved" | "rejected" | "withdrawn";

export type Application = {
	id: number;
	jobId: number;
	resumeId: number | null;
	version: number;
	coverLetter: string | null;
	jobTitle: string;
	location: string | null;
	employmentType: string | null;
	workArrangement: Job["workArrangement"];
	appliedAt: string;
	statusName: string;
	isTerminal: boolean;
	stage: 0 | 1 | 2; // 0 Received, 1 Screening/AI, 2 Interview
	outcome: ApplicationOutcome;
};

type ApiApplication = {
	id: number;
	jobId: number;
	resumeId: number | null;
	version: number;
	coverLetter: string | null;
	appliedAt: string;
	status: {
		id: number;
		name: string;
		position: number;
		isTerminal: boolean;
	};
	job: {
		id: number;
		title: string;
		location: string | null;
		employmentType: string | null;
		workArrangement: Job["workArrangement"];
		status: string;
	};
	history?: Array<{
		toStatus?: {
			name: string;
		};
	}>;
};

export type ApplicationsResponse = {
	items: ApiApplication[];
	total: number;
	page: number;
	limit: number;
};

function reachedStageFromHistory(history?: ApiApplication["history"]): 0 | 1 | 2 {
	if (!history?.length) return 0;
	const reached = new Set(
		history
			.map((entry) => entry.toStatus?.name.trim().toLowerCase())
			.filter((name): name is string => Boolean(name)),
	);
	if (reached.has("interview") || reached.has("offer") || reached.has("hired")) return 2;
	if (reached.has("screening")) return 1;
	return 0;
}

function mapStatus(
	status: ApiApplication["status"],
	history?: ApiApplication["history"],
): { stage: 0 | 1 | 2; outcome: ApplicationOutcome } {
	const name = status.name.trim().toLowerCase();
	if (name === "hired" || name === "offer") return { stage: 2, outcome: "approved" };
	if (name === "rejected") return { stage: reachedStageFromHistory(history), outcome: "rejected" };
	if (name === "withdrawn") return { stage: 0, outcome: "withdrawn" };
	if (name === "interview") return { stage: 2, outcome: "pending" };
	if (name === "screening") return { stage: 1, outcome: "pending" };
	return { stage: 0, outcome: "pending" };
}

export function toApplication(item: ApiApplication): Application {
	const { stage, outcome } = mapStatus(item.status, item.history);
	return {
		id: item.id,
		jobId: item.jobId,
		resumeId: item.resumeId,
		version: item.version,
		coverLetter: item.coverLetter,
		jobTitle: item.job.title,
		location: item.job.location,
		employmentType: item.job.employmentType,
		workArrangement: item.job.workArrangement,
		appliedAt: item.appliedAt,
		statusName: item.status.name,
		isTerminal: item.status.isTerminal,
		stage,
		outcome,
	};
}

async function errorMessage(res: Response, fallback: string): Promise<string> {
	const body = await res.json().catch(() => null);
	return body?.message ?? `${fallback} (${res.status})`;
}

export async function getApplications(): Promise<Application[]> {
	const results: Application[] = [];
	let page = 1;

	while (true) {
		const res = await authFetch(`/api/ats/applications?page=${page}&limit=100`);
		if (!res.ok) throw new Error(await errorMessage(res, "Could not load applications"));

		const data: ApplicationsResponse = await res.json();
		results.push(...data.items.map(toApplication));

		if (data.items.length === 0 || results.length >= data.total) break;
		page++;
	}

	return results;
}

export async function submitApplication(payload: {
	jobId: number;
	resumeId: number;
	coverLetter?: string;
}): Promise<void> {
	const res = await authFetch("/api/ats/applications", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			jobId: payload.jobId,
			resumeId: payload.resumeId,
			...(payload.coverLetter?.trim() ? { coverLetter: payload.coverLetter.trim() } : {}),
		}),
	});
	if (!res.ok) throw new Error(await errorMessage(res, "Could not submit application"));
}

export async function withdrawApplication(id: number, version: number): Promise<void> {
	const res = await authFetch(`/api/ats/applications/${id}/withdraw`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ version }),
	});
	if (!res.ok) throw new Error(await errorMessage(res, "Could not withdraw application"));
}