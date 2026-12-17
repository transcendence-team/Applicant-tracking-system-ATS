import type { NextRequest } from "next/server";

function getFirstHeaderValue(value: string | null): string | null {
	if (!value) return null;
	const first = value.split(",")[0]?.trim();
	return first || null;
}

function parseValidOrigin(proto: string, host: string): string | null {
	if (proto !== "http" && proto !== "https") return null;
	if (!host || /[\s/\\@]/.test(host)) return null;

	try {
		const url = new URL(`${proto}://${host}`);
		if (
			url.username !== "" ||
			url.password !== "" ||
			url.pathname !== "/" ||
			url.search !== "" ||
			url.hash !== ""
		) {
			return null;
		}
		return url.origin;
	} catch {
		return null;
	}
}

export function getPublicOrigin(request: NextRequest): string {
	const forwardedProto = getFirstHeaderValue(
		request.headers.get("x-forwarded-proto"),
	)?.toLowerCase();
	const fallbackProto = request.nextUrl.protocol.replace(/:$/, "").toLowerCase();
	const proto =
		forwardedProto === "http" || forwardedProto === "https"
			? forwardedProto
			: fallbackProto;

	const hostCandidates = [
		getFirstHeaderValue(request.headers.get("x-forwarded-host")),
		getFirstHeaderValue(request.headers.get("host")),
	];

	for (const host of hostCandidates) {
		if (!host) continue;
		const origin = parseValidOrigin(proto, host);
		if (origin) return origin;
	}

	return request.nextUrl.origin;
}

export function buildRedirectUrl(path: string, request: NextRequest): URL {
	return new URL(path, getPublicOrigin(request));
}
