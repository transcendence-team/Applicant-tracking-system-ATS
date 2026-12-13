import { NextResponse, type NextRequest } from "next/server";
import { verifyServerJwt } from "@/utils/jwt";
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
		return NextResponse.redirect(new URL("/dashboard", request.url));
	}

	if (!claims && pathname.startsWith("/dashboard")) {
		if (request.cookies.has("refreshToken")) {
			const nextPath = `${pathname}${request.nextUrl.search}`;
			const refreshUrl = new URL("/session/refresh", request.url);
			refreshUrl.searchParams.set("next", nextPath);
			return NextResponse.redirect(refreshUrl);
		}
		const response = NextResponse.redirect(new URL("/login", request.url));
		if (rawToken) {
			response.cookies.delete("token");
		}
		return response;
	}

	if (claims && pathname.startsWith("/dashboard") && !isRouteAllowedForRole(pathname, claims.role)) {
		return NextResponse.redirect(new URL("/dashboard", request.url));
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
