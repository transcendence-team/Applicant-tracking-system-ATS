import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { resolveRejectedStages, toApplication, type Application, type ApplicationsResponse } from "@/utils/applications";
import type { Job } from "@/utils/jobs";
import { verifyServerJwt, type JwtClaims } from "@/utils/jwt";
import type { Resume } from "@/utils/resume";
import type { UserRole } from "@/utils/roles";
import type { CurrentUser } from "@/utils/UserContext";

const AUTH_API_URL = process.env.AUTH_API_URL ?? "http://auth-api:8080";
const ATS_API_URL = process.env.ATS_API_URL ?? "http://ats-api:3000";

export async function getServerSession(): Promise<JwtClaims> {
	const cookieStore = await cookies();
	const token = cookieStore.get("token")?.value;
	if (!token) {
		if (cookieStore.has("refreshToken")) {
			redirect("/session/refresh");
		}
		redirect("/login");
	}

	const claims = verifyServerJwt(token);
	if (!claims) {
		redirect(cookieStore.has("refreshToken") ? "/session/refresh" : "/session/clear");
	}

	return claims;
}

export async function requireServerRole(allowedRoles: readonly UserRole[]): Promise<JwtClaims> {
	const session = await getServerSession();
	if (!allowedRoles.includes(session.role)) {
		redirect("/dashboard");
	}
	return session;
}

type JobsResponse = {
	items: Job[];
	total: number;
	page: number;
	limit: number;
};

export async function serverFetch(
	service: "auth" | "ats",
	path: string,
	init: RequestInit = {},
): Promise<Response> {
	const token = (await cookies()).get("token")?.value;
	const baseUrl = service === "auth" ? AUTH_API_URL : ATS_API_URL;
	const headers = new Headers(init.headers);

	if (token) {
		headers.set("Authorization", `Bearer ${token}`);
	}

	return fetch(`${baseUrl}${path}`, {
		...init,
		headers,
		cache: "no-store",
	});
}

export async function getServerCurrentUser(): Promise<CurrentUser | null> {
	const cookieStore = await cookies();
	const token = cookieStore.get("token")?.value;
	if (!token) {
		if (cookieStore.has("refreshToken")) {
			redirect("/session/refresh");
		}
		redirect("/login");
	}

	let res: Response;
	try {
		res = await serverFetch("auth", "/api/auth/me");
	} catch {
		return null;
	}

	if (res.status === 401) {
		redirect(cookieStore.has("refreshToken") ? "/session/refresh" : "/session/clear");
	}

	if (res.status === 404) {
		redirect("/session/clear");
	}

	if (!res.ok) {
		return null;
	}

	return (await res.json()) as CurrentUser;
}

export async function getServerJobs(): Promise<{ jobs: Job[]; error: string }> {
	const jobs: Job[] = [];
	let page = 1;

	try {
		while (true) {
			const res = await serverFetch("ats", `/api/ats/jobs?page=${page}&limit=100`);

			if (!res.ok) {
				const body = await res.json().catch(() => null);
				return {
					jobs: [],
					error: body?.message ?? "Could not load jobs. Please try again later.",
				};
			}

			const data = (await res.json()) as JobsResponse;
			jobs.push(...data.items);

			if (data.items.length === 0 || jobs.length >= data.total) break;
			page++;
		}

		return { jobs, error: "" };
	} catch {
		return { jobs: [], error: "Could not load jobs. Please try again later." };
	}
}

export async function getServerApplications(): Promise<{ applications: Application[]; error: string }> {
	const applications: Application[] = [];
	let page = 1;

	try {
		while (true) {
			const res = await serverFetch("ats", `/api/ats/applications?page=${page}&limit=100`);

			if (res.status === 401) {
				redirect("/session/clear");
			}

			if (!res.ok) {
				const body = await res.json().catch(() => null);
				return {
					applications: [],
					error: body?.message ?? "Could not load your applications.",
				};
			}

			const data = (await res.json()) as ApplicationsResponse;
			applications.push(...data.items.map(toApplication));

			if (data.items.length === 0 || applications.length >= data.total) break;
			page++;
		}

		await resolveRejectedStages(applications, (path) => serverFetch("ats", path));
		return { applications, error: "" };
	} catch (err) {
		if (err && typeof err === "object" && "digest" in err) {
			throw err;
		}
		return { applications: [], error: "Could not load your applications." };
	}
}

export async function getServerResumes(): Promise<{ resumes: Resume[]; error: string }> {
	let res: Response;
	try {
		res = await serverFetch("ats", "/api/ats/resumes");
	} catch {
		return { resumes: [], error: "Could not load your resume." };
	}

	if (res.status === 401) {
		redirect("/session/clear");
	}

	if (!res.ok) {
		return { resumes: [], error: "Could not load your resume." };
	}

	const data = await res.json();
	const resumes: Resume[] = Array.isArray(data) ? data : data.items ?? [];
	return { resumes, error: "" };
}
