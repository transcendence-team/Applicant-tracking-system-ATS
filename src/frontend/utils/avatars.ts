import { authFetch } from "@/utils/auth";
import { authUploadFile } from "@/utils/upload";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const AVATAR_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function validateAvatarFile(file: File): string | null {
	if (!AVATAR_TYPES.has(file.type)) {
		return "Choose a PNG, JPEG, or WebP image.";
	}
	if (file.size === 0) {
		return "The selected image is empty.";
	}
	if (file.size > MAX_AVATAR_BYTES) {
		return "Image must be at most 5 MB.";
	}
	return null;
}

export async function uploadAvatar(
	file: File,
	onProgress?: (percent: number) => void,
): Promise<void> {
	const validationError = validateAvatarFile(file);
	if (validationError) throw new Error(validationError);

	await authUploadFile({
		url: "/api/ats/avatars",
		file,
		networkErrorMessage: "Network error while uploading image.",
		onProgress,
	});
}

async function responseError(res: Response, fallback: string): Promise<Error> {
	const body = await res.json().catch(() => null);
	return new Error(body?.message ?? `${fallback} (${res.status})`);
}

export async function fetchAvatar(): Promise<Blob | null> {
	const res = await authFetch("/api/ats/avatars");
	if (res.status === 204 || res.status === 404) return null;
	if (!res.ok) throw await responseError(res, "Could not load avatar");
	return res.blob();
}

export async function fetchUserAvatar(userId: string): Promise<Blob | null> {
	const res = await authFetch(`/api/ats/avatars/${encodeURIComponent(userId)}`);
	if (res.status === 204 || res.status === 404) return null;
	if (!res.ok) throw await responseError(res, "Could not load user avatar");
	return res.blob();
}

export async function deleteAvatar(): Promise<void> {
	const res = await authFetch("/api/ats/avatars", { method: "DELETE" });
	if (!res.ok) throw await responseError(res, "Could not delete avatar");
}
