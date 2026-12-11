import crypto from "node:crypto";

export type UserRole = "ROLE_APPLICANT" | "ROLE_HR" | "ROLE_ADMIN";

const VALID_ROLES = new Set<string>(["ROLE_APPLICANT", "ROLE_HR", "ROLE_ADMIN"]);
const UUID_REGEX = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export type JwtClaims = {
	sub: string;
	email?: string;
	role: UserRole;
	firstName?: string;
	lastName?: string;
	iat?: number;
	nbf?: number;
	exp: number;
};

let cachedRawKey: string | undefined;
let cachedPublicKey: crypto.KeyObject | null = null;

function resolvePublicKey(rawKey = process.env.JWT_PUBLIC_KEY): crypto.KeyObject | null {
	const trimmed = rawKey?.trim().replace(/\\n/g, "\n");
	if (!trimmed) return null;

	if (trimmed === cachedRawKey && cachedPublicKey) {
		return cachedPublicKey;
	}

	const pem = trimmed.includes("-----BEGIN PUBLIC KEY-----")
		? trimmed
		: `-----BEGIN PUBLIC KEY-----\n${trimmed}\n-----END PUBLIC KEY-----`;

	try {
		cachedPublicKey = crypto.createPublicKey(pem);
		cachedRawKey = trimmed;
		return cachedPublicKey;
	} catch {
		return null;
	}
}

function decodeBase64UrlJson<T>(segment: string): T | null {
	if (!segment) return null;
	try {
		return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as T;
	} catch {
		return null;
	}
}

export function verifyServerJwt(token: string): JwtClaims | null {
	const parts = token.split(".");
	if (parts.length !== 3) return null;

	const [headerB64, payloadB64, signatureB64] = parts;
	if (!headerB64 || !payloadB64 || !signatureB64) return null;

	const header = decodeBase64UrlJson<{ alg?: string }>(headerB64);
	const payload = decodeBase64UrlJson<Partial<JwtClaims>>(payloadB64);

	if (!header || header.alg !== "RS256" || !payload) {
		return null;
	}

	if (typeof payload.sub !== "string" || !UUID_REGEX.test(payload.sub)) {
		return null;
	}

	if (typeof payload.role !== "string" || !VALID_ROLES.has(payload.role)) {
		return null;
	}

	const now = Date.now();
	if (typeof payload.exp !== "number" || payload.exp * 1000 <= now) {
		return null;
	}

	if (typeof payload.nbf === "number" && payload.nbf * 1000 > now) {
		return null;
	}

	const publicKey = resolvePublicKey();
	if (!publicKey) {
		return null;
	}

	try {
		const verified = crypto.verify(
			"RSA-SHA256",
			Buffer.from(`${headerB64}.${payloadB64}`),
			publicKey,
			Buffer.from(signatureB64, "base64url"),
		);
		if (!verified) return null;
	} catch {
		return null;
	}

	return payload as JwtClaims;
}
