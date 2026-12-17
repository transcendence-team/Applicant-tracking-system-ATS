import { clearToken, getToken, refreshAccessToken } from "@/utils/auth";

export type UploadResponse<T = unknown> = {
	status: number;
	data: T | null;
	message?: string;
};

type UploadOptions = {
	url: string;
	file: File;
	fieldName?: string;
	networkErrorMessage?: string;
	onProgress?: (percent: number) => void;
};

function sendMultipartUpload<T>(
	options: UploadOptions,
	token: string,
): Promise<UploadResponse<T>> {
	const {
		url,
		file,
		fieldName = "file",
		networkErrorMessage = "Network error while uploading file.",
		onProgress,
	} = options;

	return new Promise((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		const body = new FormData();
		body.append(fieldName, file);

		xhr.open("POST", url);
		xhr.setRequestHeader("Authorization", `Bearer ${token}`);

		xhr.upload.onprogress = (event) => {
			if (event.lengthComputable) {
				onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
			}
		};

		xhr.onload = () => {
			let data: (T & { message?: string }) | null = null;
			try {
				data = JSON.parse(xhr.responseText);
			} catch {
				data = null;
			}
			resolve({
				status: xhr.status,
				data,
				message: typeof data?.message === "string" ? data.message : undefined,
			});
		};

		xhr.onerror = () => reject(new Error(networkErrorMessage));
		xhr.onabort = () => reject(new Error("Upload cancelled."));
		xhr.send(body);
	});
}

function expireSession(): never {
	clearToken();
	window.location.replace("/login");
	throw new Error("Session expired.");
}

export async function authUploadFile<T = unknown>(
	options: UploadOptions,
): Promise<UploadResponse<T>> {
	let token = getToken();
	if (!token) {
		token = await refreshAccessToken();
	}
	if (!token) {
		return expireSession();
	}

	let result = await sendMultipartUpload<T>(options, token);

	if (result.status === 401) {
		const refreshedToken = await refreshAccessToken();
		if (!refreshedToken) {
			return expireSession();
		}
		options.onProgress?.(0);
		result = await sendMultipartUpload<T>(options, refreshedToken);
	}

	if (result.status === 401) {
		return expireSession();
	}

	if (result.status < 200 || result.status >= 300) {
		throw new Error(result.message ?? `Upload failed (${result.status})`);
	}

	options.onProgress?.(100);
	return result;
}
