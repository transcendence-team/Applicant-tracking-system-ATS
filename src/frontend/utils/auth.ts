

const COOKIE_NAME = "token";

export function getToken(): string | null {
	const cookie = document.cookie
		.split(";")
		.map((c) => c.trim())
		.find((c) => c.startsWith(`${COOKIE_NAME}=`));
	return cookie ? decodeURIComponent(cookie.slice(COOKIE_NAME.length + 1)) : null;
}

export function setToken(token: string) {
	document.cookie = `${COOKIE_NAME}=${token}; path=/; max-age=7200; SameSite=Lax; Secure`;
}

export function clearToken() {
	document.cookie = `${COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax; Secure`;
}

export async function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
	const token = getToken();
	const headers = new Headers(init.headers);
	if (token) headers.set("Authorization", `Bearer ${token}`);

	const res = await fetch(url, { ...init, headers });

	if (res.status === 401) {
		clearToken();
		window.location.href = "/login";
	}
	return res;
}