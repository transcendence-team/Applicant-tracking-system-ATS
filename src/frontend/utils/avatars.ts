import { authFetch, clearToken, getToken, refreshAccessToken } from "@/utils/auth";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const AVATAR_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export function validateAvatarFile(file: File): string | null {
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

type UploadResult = {
	status: number;
	message?: string;
};

function sendAvatarUpload(
	file: File,
	token: string | null,
	onProgress?: (percent: number) => void,
): Promise<UploadResult> {
	return new Promise((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		const body = new FormData();
		body.append("file", file);

		xhr.open("POST", "/api/ats/avatars");
		if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

		xhr.upload.onprogress = (event) => {
			if (event.lengthComputable) {
				onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
			}
		};

		xhr.onload = () => {
			let data: { message?: string } | null = null;
			try {
				data = JSON.parse(xhr.responseText);
			} catch {
				data = null;
			}
			resolve({ status: xhr.status, message: data?.message });
		};

		xhr.onerror = () => reject(new Error("Network error while uploading image."));
		xhr.onabort = () => reject(new Error("Upload cancelled."));
		xhr.send(body);
	});
}

export async function uploadAvatar(
	file: File,
	onProgress?: (percent: number) => void,
): Promise<void> {
	const validationError = validateAvatarFile(file);
	if (validationError) throw new Error(validationError);

	let token = getToken();
	if (!token) token = await refreshAccessToken();

	let result = await sendAvatarUpload(file, token, onProgress);
	if (result.status === 401) {
		const refreshedToken = await refreshAccessToken();
		if (refreshedToken) {
			onProgress?.(0);
			result = await sendAvatarUpload(file, refreshedToken, onProgress);
		}
	}

	if (result.status === 401) {
		clearToken();
		window.location.replace("/login");
		throw new Error("Session expired.");
	}
	if (result.status < 200 || result.status >= 300) {
		throw new Error(result.message ?? `Upload failed (${result.status})`);
	}

	onProgress?.(100);
}

async function responseError(res: Response, fallback: string): Promise<Error> {
	const body = await res.json().catch(() => null);
	return new Error(body?.message ?? `${fallback} (${res.status})`);
}

export async function fetchAvatar(): Promise<Blob | null> {
	const res = await authFetch("/api/ats/avatars");
	if (res.status === 404) return null;
	if (!res.ok) throw await responseError(res, "Could not load avatar");
	return res.blob();
}

export async function deleteAvatar(): Promise<void> {
	const res = await authFetch("/api/ats/avatars", { method: "DELETE" });
	if (!res.ok) throw await responseError(res, "Could not delete avatar");
}
