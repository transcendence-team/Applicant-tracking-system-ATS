import { NextResponse, type NextRequest } from "next/server";
import { buildRedirectUrl } from "@/utils/redirect";

const AUTH_API_URL = process.env.AUTH_API_URL ?? "http://auth-api:8080";
const DEFAULT_MAX_AGE_SECONDS = 900;

function resolveSafeNextPath(rawNext: string | null): string {
	if (!rawNext || !rawNext.startsWith("/dashboard") || rawNext.startsWith("//")) {
		return "/dashboard";
	}
	return rawNext;
}

function redirectToLoginAndClear(request: NextRequest): NextResponse {
	const response = NextResponse.redirect(buildRedirectUrl("/login", request));
	response.cookies.delete("token");
	response.cookies.delete("refreshToken");
	return response;
}

export async function GET(request: NextRequest) {
	const refreshToken = request.cookies.get("refreshToken")?.value;
	if (!refreshToken) {
		return redirectToLoginAndClear(request);
	}

	let res: Response;
	try {
		res = await fetch(`${AUTH_API_URL}/api/auth/refresh`, {
			method: "POST",
			headers: {
				Cookie: `refreshToken=${refreshToken}`,
			},
			cache: "no-store",
		});
	} catch {
		return redirectToLoginAndClear(request);
	}

	if (!res.ok) {
		return redirectToLoginAndClear(request);
	}

	const data = (await res.json().catch(() => null)) as {
		accessToken?: string;
		expiresIn?: number;
	} | null;

	if (!data?.accessToken) {
		return redirectToLoginAndClear(request);
	}

	const nextPath = resolveSafeNextPath(request.nextUrl.searchParams.get("next"));
	const response = NextResponse.redirect(buildRedirectUrl(nextPath, request));

	response.cookies.set("token", data.accessToken, {
		path: "/",
		maxAge: data.expiresIn ?? DEFAULT_MAX_AGE_SECONDS,
		sameSite: "lax",
		secure: true,
	});

	for (const cookie of res.headers.getSetCookie()) {
		response.headers.append("set-cookie", cookie);
	}

	return response;
}
