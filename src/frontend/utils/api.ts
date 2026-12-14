import { authFetch, clearToken, getToken, setToken } from "@/utils/auth";
import type { UserRole } from "@/utils/roles";

export type { UserRole };
export { clearToken, getToken, setToken };

export type UserProfile = {
	id: string;
	email: string;
	role: UserRole;
	firstName: string | null;
	lastName: string | null;
	phone: string | null;
	location: string | null;
	linkedinUrl: string | null;
	githubUrl: string | null;
	portfolioUrl: string | null;
	bio: string | null;
	department: string | null;
	jobTitle: string | null;
	active: boolean;
	lastLoginAt: string | null;
	createdAt: string;
	updatedAt: string;
};

export class ApiError extends Error {
	readonly status: number;
	readonly code: string;

	constructor(status: number, code: string, message: string) {
		super(message);
		this.status = status;
		this.code = code;
	}
}

export function isStaffRole(role?: UserRole | null): boolean {
	return role === "ROLE_HR" || role === "ROLE_ADMIN";
}

export function formatRoleLabel(role: UserRole): string {
	switch (role) {
		case "ROLE_ADMIN":
			return "Admin";
		case "ROLE_HR":
			return "HR Recruiter";
		case "ROLE_APPLICANT":
			return "Applicant";
	}
}

export function userDisplayName(
	user?: { firstName?: string | null; lastName?: string | null; email: string } | null
): string {
	if (!user) return "";
	const full = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
	return full || user.email;
}

export function userInitials(
	user?: { firstName?: string | null; lastName?: string | null; email: string } | null
): string {
	if (!user) return "";
	const parts = ((user.firstName?.[0] ?? "") + (user.lastName?.[0] ?? "")).toUpperCase();
	return parts || (user.email[0]?.toUpperCase() ?? "");
}

export async function apiFetch<T = unknown>(
	path: string,
	options: RequestInit & { auth?: boolean } = {}
): Promise<T> {
	const { auth = true, headers: initHeaders, body, ...rest } = options;
	const headers = new Headers(initHeaders);

	if (typeof body === "string" && !headers.has("Content-Type")) {
		headers.set("Content-Type", "application/json");
	}

	const res = auth
		? await authFetch(path, { ...rest, headers, body })
		: await fetch(path, { ...rest, headers, body });

	if (res.status === 204) {
		return undefined as T;
	}

	const contentType = res.headers.get("content-type") ?? "";
	const isJson = contentType.includes("application/json");
	const payload = isJson
		? await res.json().catch(() => null)
		: await res.text().catch(() => "");

	if (!res.ok) {
		const code =
			typeof payload === "object" && payload !== null && "error" in payload
				? String((payload as { error: unknown }).error)
				: `HTTP_${res.status}`;
		const message =
			typeof payload === "object" && payload !== null && "message" in payload
				? String((payload as { message: unknown }).message)
				: typeof payload === "string" && payload.trim().length > 0
					? payload
					: `Request failed (${res.status})`;
		throw new ApiError(res.status, code, message);
	}

	return payload as T;
}
