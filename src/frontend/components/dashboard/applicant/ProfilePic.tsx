"use client"
import { useState } from "react";
import Button from "@/components/ui/Button";
import Avatar from "@/components/ui/Avatar";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import FeedbackMessage from "@/components/ui/FeedbackMessage";
import FileUploadButton from "@/components/ui/FileUploadButton";
import ProgressBar from "@/components/ui/ProgressBar";
import SectionCard from "@/components/ui/SectionCard";
import { useCurrentUser, getInitials } from "@/utils/UserContext";
import { useAvatar } from "@/hooks/useAvatar";
import { deleteAvatar, uploadAvatar } from "@/utils/avatars";

export default function ProfilePic() {
	const { user } = useCurrentUser();
	const [operation, setOperation] = useState<"upload" | "delete" | null>(null);
	const [progress, setProgress] = useState(0);
	const [error, setError] = useState("");
	const [deleteOpen, setDeleteOpen] = useState(false);
	const [deleteError, setDeleteError] = useState("");
	const busy = operation !== null;
	const { avatarUrl, hasAvatar, refresh, clear } = useAvatar();

	async function handleFileChange(file: File) {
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
		setDeleteError("");
		setOperation("delete");
		try {
			await deleteAvatar();
			clear();
			setDeleteOpen(false);
		} catch (err) {
			setDeleteError(err instanceof Error ? err.message : "Could not delete image.");
		} finally {
			setOperation(null);
		}
	}

	return (
		<SectionCard title="Profile photo">
			<div className="flex flex-wrap items-center gap-5">
				<Avatar size="lg" src={avatarUrl} alt="Profile photo" initials={getInitials(user)} />
				<div className="flex flex-col items-start gap-2">
					<FileUploadButton
						accept="image/png,image/jpeg,image/webp"
						disabled={busy}
						uploading={operation === "upload"}
						onFile={handleFileChange}
					>
						Upload
					</FileUploadButton>
					<Button
						type="button"
						variant="dangerLink"
						disabled={busy || !hasAvatar}
						onClick={() => {
							setError("");
							setDeleteError("");
							setDeleteOpen(true);
						}}
					>
						Delete
					</Button>
					{operation === "upload" && (
						<ProgressBar compact className="w-36" label="Uploading profile photo" value={progress} />
					)}
				</div>
			</div>
			<FeedbackMessage className="mt-3">{error}</FeedbackMessage>
			{deleteOpen && (
				<ConfirmDialog
					title="Delete profile photo?"
					description="Your initials will appear in place of your photo. This action cannot be undone."
					confirmLabel="Delete photo"
					busyLabel="Deleting..."
					busy={operation === "delete"}
					error={deleteError}
					onConfirm={handleDelete}
					onClose={() => setDeleteOpen(false)}
				/>
			)}
		</SectionCard>
	);
}
