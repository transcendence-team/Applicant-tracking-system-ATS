"use client";
import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { ApiError, apiFetch, type UserProfile } from "@/utils/api";

const inputClass =
	"w-full h-11 rounded-[12px] bg-white border border-[#DEDEDE] focus:border-[#1A1A1A] px-4 text-sm outline-none transition-colors";

export default function SettingsPage() {
	const { user, setUser, logout } = useAuth();

	// Change email state
	const [newEmail, setNewEmail] = useState("");
	const [emailPassword, setEmailPassword] = useState("");
	const [emailLoading, setEmailLoading] = useState(false);
	const [emailFeedback, setEmailFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(
		null
	);

	// Change password state
	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [passwordLoading, setPasswordLoading] = useState(false);
	const [passwordFeedback, setPasswordFeedback] = useState<{
		kind: "ok" | "err";
		text: string;
	} | null>(null);

	// Delete account state
	const [deleteModalOpen, setDeleteModalOpen] = useState(false);

	useEffect(() => {
		if (!deleteModalOpen) return;
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") setDeleteModalOpen(false);
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [deleteModalOpen]);
	const [deletePassword, setDeletePassword] = useState("");
	const [deleteLoading, setDeleteLoading] = useState(false);
	const [deleteError, setDeleteError] = useState("");

	async function handleEmailChange(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setEmailFeedback(null);

		const trimmed = newEmail.trim().toLowerCase();
		if (!trimmed || trimmed === user?.email) {
			setEmailFeedback({ kind: "err", text: "Enter a new email address different from your current one." });
			return;
		}
		if (!emailPassword) {
			setEmailFeedback({ kind: "err", text: "Current password is required to change your email." });
			return;
		}

		setEmailLoading(true);
		try {
			const updated = await apiFetch<UserProfile>("/api/auth/me", {
				method: "PATCH",
				body: JSON.stringify({ email: trimmed, password: emailPassword }),
			});
			setUser(updated);
			setNewEmail("");
			setEmailPassword("");
			setEmailFeedback({ kind: "ok", text: `Email updated to ${updated.email}.` });
		} catch (err) {
			setEmailFeedback({
				kind: "err",
				text: err instanceof ApiError ? err.message : "Could not update email.",
			});
		} finally {
			setEmailLoading(false);
		}
	}

	async function handlePasswordChange(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setPasswordFeedback(null);

		if (newPassword.length < 6) {
			setPasswordFeedback({ kind: "err", text: "New password must be at least 6 characters." });
			return;
		}
		if (newPassword !== confirmPassword) {
			setPasswordFeedback({ kind: "err", text: "New passwords do not match." });
			return;
		}

		setPasswordLoading(true);
		try {
			await apiFetch<string>("/api/auth/change-password", {
				method: "POST",
				body: JSON.stringify({ currentPassword, newPassword }),
			});
			setCurrentPassword("");
			setNewPassword("");
			setConfirmPassword("");
			setPasswordFeedback({ kind: "ok", text: "Password changed successfully." });
		} catch (err) {
			setPasswordFeedback({
				kind: "err",
				text: err instanceof ApiError ? err.message : "Could not change password.",
			});
		} finally {
			setPasswordLoading(false);
		}
	}

	async function handleDeleteAccount(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		if (!deletePassword) {
			setDeleteError("Enter your current password to confirm deletion.");
			return;
		}

		setDeleteLoading(true);
		setDeleteError("");
		try {
			await apiFetch<string>("/api/auth/me", {
				method: "DELETE",
				body: JSON.stringify({ password: deletePassword }),
			});
			logout();
		} catch (err) {
			setDeleteError(err instanceof ApiError ? err.message : "Could not delete account.");
			setDeleteLoading(false);
		}
	}

	return (
		<div className="max-w-3xl space-y-8">
			<PageHeader
				title="Account settings"
				subtitle="Manage your sign-in email, password security, and account lifecycle"
			/>

			<section className="p-6 rounded-[24px] bg-[#F5F5F5] space-y-4">
				<div>
					<h2 className="text-lg font-bold text-[#1A1A1A]">Email address</h2>
					<p className="text-xs text-[#1A1A1A]/65">
						Current email: <span className="font-semibold text-[#1A1A1A]">{user?.email ?? "..."}</span>
					</p>
				</div>

				<form onSubmit={handleEmailChange} className="space-y-4">
					<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
						<input
							type="email"
							required
							value={newEmail}
							onChange={(e) => setNewEmail(e.target.value)}
							placeholder="New email address"
							className={inputClass}
						/>
						<input
							type="password"
							required
							value={emailPassword}
							onChange={(e) => setEmailPassword(e.target.value)}
							placeholder="Confirm with current password"
							className={inputClass}
						/>
					</div>

					{emailFeedback && (
						<p
							className={`text-sm font-medium ${
								emailFeedback.kind === "ok" ? "text-emerald-700" : "text-red-600"
							}`}
						>
							{emailFeedback.text}
						</p>
					)}

					<div className="flex justify-end">
						<button
							type="submit"
							disabled={emailLoading}
							className="h-10 px-5 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black disabled:opacity-50 cursor-pointer"
						>
							{emailLoading ? "Updating..." : "Update email"}
						</button>
					</div>
				</form>
			</section>

			<section className="p-6 rounded-[24px] bg-[#F5F5F5] space-y-4">
				<div>
					<h2 className="text-lg font-bold text-[#1A1A1A]">Change password</h2>
					<p className="text-xs text-[#1A1A1A]/65">
						Choose a strong password of at least 6 characters.
					</p>
				</div>

				<form onSubmit={handlePasswordChange} className="space-y-4">
					<div className="grid grid-cols-1 md:grid-cols-3 gap-4">
						<input
							type="password"
							required
							value={currentPassword}
							onChange={(e) => setCurrentPassword(e.target.value)}
							placeholder="Current password"
							className={inputClass}
						/>
						<input
							type="password"
							required
							minLength={6}
							value={newPassword}
							onChange={(e) => setNewPassword(e.target.value)}
							placeholder="New password (min 6)"
							className={inputClass}
						/>
						<input
							type="password"
							required
							minLength={6}
							value={confirmPassword}
							onChange={(e) => setConfirmPassword(e.target.value)}
							placeholder="Confirm new password"
							className={inputClass}
						/>
					</div>

					{passwordFeedback && (
						<p
							className={`text-sm font-medium ${
								passwordFeedback.kind === "ok" ? "text-emerald-700" : "text-red-600"
							}`}
						>
							{passwordFeedback.text}
						</p>
					)}

					<div className="flex justify-end">
						<button
							type="submit"
							disabled={passwordLoading}
							className="h-10 px-5 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black disabled:opacity-50 cursor-pointer"
						>
							{passwordLoading ? "Saving..." : "Change password"}
						</button>
					</div>
				</form>
			</section>

			<section className="p-6 rounded-[24px] border border-red-200 bg-red-50/50 space-y-3">
				<div className="flex flex-wrap items-center justify-between gap-4">
					<div>
						<h2 className="text-lg font-bold text-red-700">Delete account</h2>
						<p className="text-xs text-red-900/70">
							Permanently delete your account credentials from the authentication service. This action cannot be undone.
						</p>
					</div>
					<button
						type="button"
						onClick={() => {
							setDeleteModalOpen(true);
							setDeleteError("");
							setDeletePassword("");
						}}
						className="h-10 px-5 rounded-[12px] bg-red-600 text-white text-sm font-semibold hover:bg-red-700 cursor-pointer"
					>
						Delete my account
					</button>
				</div>
			</section>

			{deleteModalOpen &&
				createPortal(
					<div
						onClick={() => setDeleteModalOpen(false)}
						className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
					>
						<div
							role="dialog"
							aria-modal="true"
							onClick={(e) => e.stopPropagation()}
							className="w-full max-w-md max-h-[90vh] overflow-y-auto p-6 rounded-[24px] bg-white space-y-4"
						>
							<h3 className="text-xl font-bold text-[#1A1A1A]">Confirm account deletion</h3>
							<p className="text-sm text-[#1A1A1A]/75">
								Enter your current password to permanently delete{" "}
								<span className="font-semibold">{user?.email}</span>.
							</p>

							<form onSubmit={handleDeleteAccount} className="space-y-4">
								<input
									type="password"
									required
									autoFocus
									value={deletePassword}
									onChange={(e) => setDeletePassword(e.target.value)}
									placeholder="Current password"
									className={inputClass}
								/>

								{deleteError && <p className="text-sm text-red-600">{deleteError}</p>}

								<div className="flex justify-end gap-3">
									<button
										type="button"
										onClick={() => setDeleteModalOpen(false)}
										className="h-10 px-4 rounded-[12px] bg-[#EDEDED] text-sm font-medium hover:bg-[#DEDEDE] cursor-pointer"
									>
										Cancel
									</button>
									<button
										type="submit"
										disabled={deleteLoading}
										className="h-10 px-5 rounded-[12px] bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
									>
										{deleteLoading ? "Deleting..." : "Permanently delete"}
									</button>
								</div>
							</form>
						</div>
					</div>,
					document.body
				)}
		</div>
	);
}
