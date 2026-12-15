const COOKIE_NAME = "token";
const DEFAULT_MAX_AGE_SECONDS = 900;

let refreshPromise: Promise<string | null> | null = null;

export function getToken(): string | null {
	if (typeof document === "undefined") return null;
	const cookie = document.cookie
		.split(";")
		.map((c) => c.trim())
		.find((c) => c.startsWith(`${COOKIE_NAME}=`));
	return cookie ? decodeURIComponent(cookie.slice(COOKIE_NAME.length + 1)) : null;
}

export function setToken(token: string, maxAgeSeconds = DEFAULT_MAX_AGE_SECONDS) {
	if (typeof document === "undefined") return;
	document.cookie = `${COOKIE_NAME}=${token}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax; Secure`;
}

export function clearToken() {
	if (typeof document === "undefined") return;
	document.cookie = `${COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax; Secure`;
}

export async function refreshAccessToken(): Promise<string | null> {
	if (!refreshPromise) {
		refreshPromise = fetch("/api/auth/refresh", {
			method: "POST",
			credentials: "include",
		})
			.then(async (res) => {
				if (!res.ok) {
					return null;
				}
				const data = (await res.json()) as { accessToken?: string; expiresIn?: number };
				if (!data.accessToken) {
					return null;
				}
				setToken(data.accessToken, data.expiresIn ?? DEFAULT_MAX_AGE_SECONDS);
				return data.accessToken;
			})
			.catch(() => null)
			.finally(() => {
				refreshPromise = null;
			});
	}
	return refreshPromise;
}

export async function logout(): Promise<void> {
	try {
		await fetch("/api/auth/logout", {
			method: "POST",
			credentials: "include",
		});
	} catch {
		// Best-effort server revocation; always clear local token cookie.
	}
	clearToken();
}

async function isCredentialRejection(res: Response): Promise<boolean> {
	const contentType = res.headers.get("content-type") ?? "";
	if (!contentType.includes("application/json")) return false;
	const payload = await res.clone().json().catch(() => null);
	return (
		typeof payload === "object" &&
		payload !== null &&
		(payload as { error?: unknown }).error === "INVALID_CREDENTIALS"
	);
}

export async function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
	let token = getToken();
	if (!token) {
		token = await refreshAccessToken();
	}

	const headers = new Headers(init.headers);
	if (token) headers.set("Authorization", `Bearer ${token}`);

	let res = await fetch(url, { ...init, headers });

	if (res.status === 401 && !(await isCredentialRejection(res))) {
		const refreshedToken = await refreshAccessToken();
		if (refreshedToken) {
			const retryHeaders = new Headers(init.headers);
			retryHeaders.set("Authorization", `Bearer ${refreshedToken}`);
			res = await fetch(url, { ...init, headers: retryHeaders });
		}
	}

	if (res.status === 401 && !(await isCredentialRejection(res))) {
		clearToken();
		window.location.replace("/login");
	}
	return res;
}
