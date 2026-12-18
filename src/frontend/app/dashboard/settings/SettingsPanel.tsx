"use client";

import { useState, type FormEvent } from "react";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { ApiError, apiFetch, type UserProfile } from "@/utils/api";
import Button from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import FeedbackMessage, { type Feedback } from "@/components/ui/FeedbackMessage";
import Input from "@/components/ui/Input";
import SectionCard from "@/components/ui/SectionCard";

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

	async function deleteAccount() {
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

			<SectionCard
				title="Email address"
				description={<>Current email: <span className="font-semibold text-primary-dark">{user?.email ?? "Loading..."}</span></>}
			>
				<form onSubmit={changeEmail} className="space-y-4">
					<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
						<Input
							compact
							label="New email address"
							type="email"
							autoComplete="email"
							required
							value={newEmail}
							onChange={(event) => setNewEmail(event.target.value)}
							placeholder="New email address"
							disabled={emailBusy}
						/>
						<Input
							compact
							label="Current password"
							type="password"
							autoComplete="current-password"
							required
							value={emailPassword}
							onChange={(event) => setEmailPassword(event.target.value)}
							placeholder="Confirm with current password"
							disabled={emailBusy}
						/>
					</div>
					<FeedbackMessage kind={emailFeedback?.kind}>{emailFeedback?.message}</FeedbackMessage>
					<div className="flex justify-end">
						<Button
							size="sm"
							type="submit"
							disabled={emailBusy || !user}
						>
							{emailBusy ? "Updating..." : "Update email"}
						</Button>
					</div>
				</form>
			</SectionCard>

			<SectionCard title="Change password" description="Choose a new password of at least 6 characters.">
				<form onSubmit={changePassword} className="space-y-4">
					<div className="grid grid-cols-1 gap-4 md:grid-cols-3">
						<Input
							compact
							label="Current password"
							type="password"
							autoComplete="current-password"
							required
							value={currentPassword}
							onChange={(event) => setCurrentPassword(event.target.value)}
							placeholder="Current password"
							disabled={passwordBusy}
						/>
						<Input
							compact
							label="New password"
							type="password"
							autoComplete="new-password"
							minLength={6}
							required
							value={newPassword}
							onChange={(event) => setNewPassword(event.target.value)}
							placeholder="New password"
							disabled={passwordBusy}
						/>
						<Input
							compact
							label="Confirm new password"
							type="password"
							autoComplete="new-password"
							minLength={6}
							required
							value={confirmPassword}
							onChange={(event) => setConfirmPassword(event.target.value)}
							placeholder="Confirm new password"
							disabled={passwordBusy}
						/>
					</div>
					<FeedbackMessage kind={passwordFeedback?.kind}>{passwordFeedback?.message}</FeedbackMessage>
					<div className="flex justify-end">
						<Button
							size="sm"
							type="submit"
							disabled={passwordBusy}
						>
							{passwordBusy ? "Saving..." : "Change password"}
						</Button>
					</div>
				</form>
			</SectionCard>

			<SectionCard title="Delete account" danger>
				<div className="flex flex-wrap items-center justify-between gap-4">
					<p className="max-w-xl text-sm text-red-900/70">
						Permanently delete your account from the authentication service. This action cannot be undone.
					</p>
					<Button
						size="sm"
						variant="danger"
						type="button"
						onClick={() => {
							setDeletePassword("");
							setDeleteError("");
							setDeleteOpen(true);
						}}
					>
						Delete my account
					</Button>
				</div>
			</SectionCard>

			{deleteOpen && (
				<ConfirmDialog
					title="Confirm account deletion"
					description={<>Enter your current password to permanently delete <span className="font-semibold">{user?.email}</span>.</>}
					confirmLabel="Permanently delete"
					busyLabel="Deleting..."
					busy={deleteBusy}
					error={deleteError}
					onClose={() => setDeleteOpen(false)}
					onConfirm={deleteAccount}
				>
					<Input
						compact
						label="Current password"
						type="password"
						autoComplete="current-password"
						required
						autoFocus
						value={deletePassword}
						onChange={(event) => setDeletePassword(event.target.value)}
						placeholder="Current password"
						disabled={deleteBusy}
					/>
				</ConfirmDialog>
			)}
		</div>
	);
}
