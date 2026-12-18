import { NextResponse, type NextRequest } from "next/server";
import { verifyServerJwt } from "@/utils/jwt";
import { buildRedirectUrl } from "@/utils/redirect";
import { isRouteAllowedForRole } from "@/utils/roles";

export function proxy(request: NextRequest) {
	const rawToken = request.cookies.get("token")?.value;
	const claims = rawToken ? verifyServerJwt(rawToken) : null;
	const pathname = request.nextUrl.pathname;
	const isAuthPage = pathname.startsWith("/login") || pathname.startsWith("/register");
	const isVerifyingEmail =
		pathname.startsWith("/login") &&
		request.nextUrl.searchParams.has("verifyToken");

	if (claims && !isVerifyingEmail && isAuthPage) {
		return NextResponse.redirect(buildRedirectUrl("/dashboard", request));
	}

	if (!claims && pathname.startsWith("/dashboard")) {
		if (request.cookies.has("refreshToken")) {
			const nextPath = `${pathname}${request.nextUrl.search}`;
			const refreshUrl = buildRedirectUrl("/session/refresh", request);
			refreshUrl.searchParams.set("next", nextPath);
			return NextResponse.redirect(refreshUrl);
		}
		const response = NextResponse.redirect(buildRedirectUrl("/login", request));
		if (rawToken) {
			response.cookies.delete("token");
		}
		return response;
	}

	if (claims && pathname.startsWith("/dashboard") && !isRouteAllowedForRole(pathname, claims.role)) {
		return NextResponse.redirect(buildRedirectUrl("/dashboard", request));
	}

	const response = NextResponse.next();
	if (rawToken && !claims) {
		response.cookies.delete("token");
	}
	return response;
}

export const config = {
	matcher: ["/dashboard/:path*", "/login/:path*", "/register/:path*"],
};
