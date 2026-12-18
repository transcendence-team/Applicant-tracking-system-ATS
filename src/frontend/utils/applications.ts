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

export type ApiApplication = {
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
};

export type ApplicationsResponse = {
	items: ApiApplication[];
	total: number;
	page: number;
	limit: number;
};

function mapStatus(status: ApiApplication["status"]): { stage: 0 | 1 | 2; outcome: ApplicationOutcome } {
	const name = status.name.trim().toLowerCase();
	if (name === "hired" || name === "offer") return { stage: 2, outcome: "approved" };
	if (name === "rejected") return { stage: 0, outcome: "rejected" };
	if (name === "withdrawn") return { stage: 0, outcome: "withdrawn" };
	if (name === "interview") return { stage: 2, outcome: "pending" };
	if (name === "screening") return { stage: 1, outcome: "pending" };
	return { stage: 0, outcome: "pending" };
}

export function toApplication(item: ApiApplication): Application {
	const { stage, outcome } = mapStatus(item.status);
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

// The list response has no history. Only look up details for rejected applications.
export async function resolveRejectedStages(applications: Application[], request: (path: string) => Promise<Response>) {
	const rejected = applications.filter((app) => app.outcome === "rejected");
	if (!rejected.length) return;
	const response = await request("/api/ats/statuses").catch(() => null);
	if (!response?.ok) return;
	const statuses: { id: number; name: string }[] = await response.json();
	const stages = new Map(statuses.map(({ id, name }) => [id, name]));
	await Promise.all(rejected.map(async (app) => {
		try {
			const res = await request(`/api/ats/applications/${app.id}`);
			if (!res.ok) return;
			const { history }: { history: { toStatusId: number }[] } = await res.json();
			const reached = new Set(history.map(({ toStatusId }) => stages.get(toStatusId)));
			app.stage = reached.has("Interview") ? 2 : reached.has("Screening") ? 1 : 0;
		} catch {
			// Only mark stages confirmed by the history.
		}
	}));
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

	await resolveRejectedStages(results, authFetch);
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