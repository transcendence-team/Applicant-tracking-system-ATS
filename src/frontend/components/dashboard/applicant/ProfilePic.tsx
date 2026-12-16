"use client"
import { useRef, useState } from "react";
import Image from "next/image";
import { useCurrentUser, getInitials } from "@/utils/UserContext";
import { useAvatar } from "@/hooks/useAvatar";
import { deleteAvatar, uploadAvatar } from "@/utils/avatars";

export default function PhotoPic() {
	const { user } = useCurrentUser();
	const inputRef = useRef<HTMLInputElement>(null);
	const [operation, setOperation] = useState<"upload" | "delete" | null>(null);
	const [progress, setProgress] = useState(0);
	const [error, setError] = useState("");
	const busy = operation !== null;
	const { avatarUrl, hasAvatar, refresh } = useAvatar(user?.id);

	async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;

		setError("");
		setProgress(0);
		setOperation("upload");
		try {
			await uploadAvatar(file, setProgress);
			refresh();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not upload image.");
		} finally {
			setOperation(null);
		}
	}

	async function handleDelete() {
		setError("");
		setOperation("delete");
		try {
			await deleteAvatar();
			refresh();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not delete image.");
		} finally {
			setOperation(null);
		}
	}

	return (
		<section className="p-6 rounded-[20px] border border-[#D9D9D9]">
			<h2 className="text-xl font-semibold mb-4">Profile photo</h2>
			<div className="flex items-center gap-5">
				<div className="w-20 h-20 rounded-full bg-[#EDEDED] flex items-center justify-center text-2xl font-semibold overflow-hidden">
					{avatarUrl
						? <Image src={avatarUrl} alt="Profile photo" width={80} height={80} unoptimized className="w-full h-full object-cover" />
						: getInitials(user)}
				</div>
				<div className="flex flex-col items-start gap-2">
					<input
						ref={inputRef}
						type="file"
						accept="image/png,image/jpeg,image/webp"
						className="hidden"
						onChange={handleFileChange}
						disabled={busy}
					/>
					<button
						type="button"
						onClick={() => inputRef.current?.click()}
						disabled={busy}
						className="h-6 px-4 rounded-[10px] bg-[#1A1A1A] text-white text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
					>
						{operation === "upload" ? "Uploading..." : "Upload"}
					</button>
					<button
						type="button"
						onClick={handleDelete}
						disabled={busy || !hasAvatar}
						className="text-sm text-red-600 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
					>
						{operation === "delete" ? "Deleting..." : "Delete"}
					</button>
					{operation === "upload" && (
						<div className="w-36" role="progressbar" aria-label="Uploading profile photo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
							<div className="h-1.5 w-full rounded-full bg-[#EDEDED]">
								<div className="h-1.5 rounded-full bg-[#1A1A1A] transition-[width]" style={{ width: `${progress}%` }} />
							</div>
							<p className="mt-1 text-xs text-gray-600">{progress}%</p>
						</div>
					)}
				</div>
			</div>
			{error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
		</section>
	);
}