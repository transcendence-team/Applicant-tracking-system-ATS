import { NextResponse, type NextRequest } from "next/server";
import { verifyServerJwt } from "@/utils/jwt";

export function proxy(request: NextRequest) {
	const rawToken = request.cookies.get("token")?.value;
	const hasValidToken = rawToken ? verifyServerJwt(rawToken) !== null : false;
	const pathname = request.nextUrl.pathname;
	const isAuthPage = pathname.startsWith("/login") || pathname.startsWith("/register");
	const isVerifyingEmail =
		pathname.startsWith("/login") &&
		request.nextUrl.searchParams.has("verifyToken");

	if (hasValidToken && !isVerifyingEmail && isAuthPage) {
		return NextResponse.redirect(new URL("/dashboard", request.url));
	}

	if (!hasValidToken && pathname.startsWith("/dashboard")) {
		const response = NextResponse.redirect(new URL("/login", request.url));
		if (rawToken) {
			response.cookies.delete("token");
		}
		return response;
	}

	const response = NextResponse.next();
	if (rawToken && !hasValidToken) {
		response.cookies.delete("token");
	}
	return response;
}

export const config = {
	matcher: ["/dashboard/:path*", "/login/:path*", "/register/:path*"],
};
