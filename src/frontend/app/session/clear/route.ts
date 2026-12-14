import { NextResponse, type NextRequest } from "next/server";

const AUTH_API_URL = process.env.AUTH_API_URL ?? "http://auth-api:8080";

export async function GET(request: NextRequest) {
	const refreshToken = request.cookies.get("refreshToken")?.value;
	if (refreshToken) {
		await fetch(`${AUTH_API_URL}/api/auth/logout`, {
			method: "POST",
			headers: {
				Cookie: `refreshToken=${refreshToken}`,
			},
			cache: "no-store",
		}).catch(() => {});
	}

	const response = NextResponse.redirect(new URL("/login", request.url));
	response.cookies.delete("token");
	response.cookies.delete("refreshToken");
	return response;
}
