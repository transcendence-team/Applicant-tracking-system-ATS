"use client";

import { useEffect, useState, type FormEvent } from "react";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { ApiError, apiFetch, type UserProfile } from "@/utils/api";

const inputClass =
	"h-11 w-full rounded-[12px] border border-[#DEDEDE] bg-white px-4 text-sm outline-none transition-colors focus:border-[#1A1A1A] disabled:opacity-60";

type Feedback = { kind: "success" | "error"; message: string };

function FeedbackMessage({ feedback }: { feedback: Feedback | null }) {
	if (!feedback) return null;
	return (
		<p
			role={feedback.kind === "error" ? "alert" : "status"}
			className={`text-sm ${feedback.kind === "success" ? "text-emerald-700" : "text-red-600"}`}
		>
			{feedback.message}
		</p>
	);
}

export default function SettingsPanel() {
	const { user, setUser, logout } = useAuth();
	const [newEmail, setNewEmail] = useState("");
	const [emailPassword, setEmailPassword] = useState("");
	const [emailBusy, setEmailBusy] = useState(false);
	const [emailFeedback, setEmailFeedback] = useState<Feedback | null>(null);

	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [passwordBusy, setPasswordBusy] = useState(false);
	const [passwordFeedback, setPasswordFeedback] = useState<Feedback | null>(null);

	const [deleteOpen, setDeleteOpen] = useState(false);
	const [deletePassword, setDeletePassword] = useState("");
	const [deleteBusy, setDeleteBusy] = useState(false);
	const [deleteError, setDeleteError] = useState("");

	useEffect(() => {
		if (!deleteOpen) return;
		function handleKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape" && !deleteBusy) setDeleteOpen(false);
		}
		document.addEventListener("keydown", handleKeyDown);
		return () => document.removeEventListener("keydown", handleKeyDown);
	}, [deleteBusy, deleteOpen]);

	async function changeEmail(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setEmailFeedback(null);
		const email = newEmail.trim().toLowerCase();
		if (email === user?.email.toLowerCase()) {
			setEmailFeedback({ kind: "error", message: "Enter an email address different from your current one." });
			return;
		}

		setEmailBusy(true);
		try {
			const updated = await apiFetch<UserProfile>("/api/auth/me", {
				method: "PATCH",
				body: JSON.stringify({ email, password: emailPassword }),
			});
			setUser(updated);
			setNewEmail("");
			setEmailPassword("");
			setEmailFeedback({
				kind: "success",
				message: `Email updated to ${updated.email}. Verify the new address to continue receiving account emails.`,
			});
		} catch (error) {
			setEmailFeedback({
				kind: "error",
				message: error instanceof ApiError ? error.message : "Could not update email.",
			});
		} finally {
			setEmailBusy(false);
		}
	}

	async function changePassword(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setPasswordFeedback(null);
		if (newPassword !== confirmPassword) {
			setPasswordFeedback({ kind: "error", message: "New passwords do not match." });
			return;
		}

		setPasswordBusy(true);
		try {
			await apiFetch("/api/auth/change-password", {
				method: "POST",
				body: JSON.stringify({ currentPassword, newPassword }),
			});
			setCurrentPassword("");
			setNewPassword("");
			setConfirmPassword("");
			setPasswordFeedback({ kind: "success", message: "Password changed successfully." });
		} catch (error) {
			setPasswordFeedback({
				kind: "error",
				message: error instanceof ApiError ? error.message : "Could not change password.",
			});
		} finally {
			setPasswordBusy(false);
		}
	}

	async function deleteAccount(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setDeleteBusy(true);
		setDeleteError("");
		try {
			await apiFetch("/api/auth/me", {
				method: "DELETE",
				body: JSON.stringify({ password: deletePassword }),
			});
			await logout();
		} catch (error) {
			setDeleteError(error instanceof ApiError ? error.message : "Could not delete account.");
			setDeleteBusy(false);
		}
	}

	return (
		<div className="max-w-3xl space-y-6">
			<PageHeader
				title="Account settings"
				subtitle="Manage your sign-in email, password, and account."
			/>

			<section className="space-y-4 rounded-[20px] border border-[#E5E5E5] bg-white p-6">
				<div>
					<h2 className="text-lg font-bold text-[#1A1A1A]">Email address</h2>
					<p className="text-sm text-[#1A1A1A]/60">
						Current email: <span className="font-semibold text-[#1A1A1A]">{user?.email ?? "Loading..."}</span>
					</p>
				</div>
				<form onSubmit={changeEmail} className="space-y-4">
					<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
						<input
							aria-label="New email address"
							type="email"
							autoComplete="email"
							required
							value={newEmail}
							onChange={(event) => setNewEmail(event.target.value)}
							placeholder="New email address"
							className={inputClass}
							disabled={emailBusy}
						/>
						<input
							aria-label="Current password"
							type="password"
							autoComplete="current-password"
							required
							value={emailPassword}
							onChange={(event) => setEmailPassword(event.target.value)}
							placeholder="Confirm with current password"
							className={inputClass}
							disabled={emailBusy}
						/>
					</div>
					<FeedbackMessage feedback={emailFeedback} />
					<div className="flex justify-end">
						<button
							type="submit"
							disabled={emailBusy || !user}
							className="h-10 cursor-pointer rounded-[12px] bg-[#1A1A1A] px-5 text-sm font-semibold text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
						>
							{emailBusy ? "Updating..." : "Update email"}
						</button>
					</div>
				</form>
			</section>

			<section className="space-y-4 rounded-[20px] border border-[#E5E5E5] bg-white p-6">
				<div>
					<h2 className="text-lg font-bold text-[#1A1A1A]">Change password</h2>
					<p className="text-sm text-[#1A1A1A]/60">Choose a new password of at least 6 characters.</p>
				</div>
				<form onSubmit={changePassword} className="space-y-4">
					<div className="grid grid-cols-1 gap-4 md:grid-cols-3">
						<input
							aria-label="Current password"
							type="password"
							autoComplete="current-password"
							required
							value={currentPassword}
							onChange={(event) => setCurrentPassword(event.target.value)}
							placeholder="Current password"
							className={inputClass}
							disabled={passwordBusy}
						/>
						<input
							aria-label="New password"
							type="password"
							autoComplete="new-password"
							minLength={6}
							required
							value={newPassword}
							onChange={(event) => setNewPassword(event.target.value)}
							placeholder="New password"
							className={inputClass}
							disabled={passwordBusy}
						/>
						<input
							aria-label="Confirm new password"
							type="password"
							autoComplete="new-password"
							minLength={6}
							required
							value={confirmPassword}
							onChange={(event) => setConfirmPassword(event.target.value)}
							placeholder="Confirm new password"
							className={inputClass}
							disabled={passwordBusy}
						/>
					</div>
					<FeedbackMessage feedback={passwordFeedback} />
					<div className="flex justify-end">
						<button
							type="submit"
							disabled={passwordBusy}
							className="h-10 cursor-pointer rounded-[12px] bg-[#1A1A1A] px-5 text-sm font-semibold text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
						>
							{passwordBusy ? "Saving..." : "Change password"}
						</button>
					</div>
				</form>
			</section>

			<section className="space-y-3 rounded-[20px] border border-red-200 bg-red-50/50 p-6">
				<h2 className="text-lg font-bold text-red-700">Delete account</h2>
				<div className="flex flex-wrap items-center justify-between gap-4">
					<p className="max-w-xl text-sm text-red-900/70">
						Permanently delete your account from the authentication service. This action cannot be undone.
					</p>
					<button
						type="button"
						onClick={() => {
							setDeletePassword("");
							setDeleteError("");
							setDeleteOpen(true);
						}}
						className="h-10 cursor-pointer rounded-[12px] bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700"
					>
						Delete my account
					</button>
				</div>
			</section>

			{deleteOpen && (
				<div
					role="presentation"
					onMouseDown={(event) => {
						if (event.target === event.currentTarget && !deleteBusy) setDeleteOpen(false);
					}}
					className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
				>
					<section
						role="dialog"
						aria-modal="true"
						aria-labelledby="delete-account-title"
						className="w-full max-w-md space-y-4 rounded-[24px] bg-white p-6"
					>
						<div>
							<h2 id="delete-account-title" className="text-xl font-bold text-[#1A1A1A]">
								Confirm account deletion
							</h2>
							<p className="mt-2 text-sm text-[#1A1A1A]/70">
								Enter your current password to permanently delete <span className="font-semibold">{user?.email}</span>.
							</p>
						</div>
						<form onSubmit={deleteAccount} className="space-y-4">
							<input
								aria-label="Current password"
								type="password"
								autoComplete="current-password"
								required
								autoFocus
								value={deletePassword}
								onChange={(event) => setDeletePassword(event.target.value)}
								placeholder="Current password"
								className={inputClass}
								disabled={deleteBusy}
							/>
							{deleteError && <p role="alert" className="text-sm text-red-600">{deleteError}</p>}
							<div className="flex justify-end gap-3">
								<button
									type="button"
									onClick={() => setDeleteOpen(false)}
									disabled={deleteBusy}
									className="h-10 cursor-pointer rounded-[12px] bg-[#EDEDED] px-4 text-sm font-medium hover:bg-[#DEDEDE] disabled:opacity-50"
								>
									Cancel
								</button>
								<button
									type="submit"
									disabled={deleteBusy}
									className="h-10 cursor-pointer rounded-[12px] bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
								>
									{deleteBusy ? "Deleting..." : "Permanently delete"}
								</button>
							</div>
						</form>
					</section>
				</div>
			)}
		</div>
	);
}
