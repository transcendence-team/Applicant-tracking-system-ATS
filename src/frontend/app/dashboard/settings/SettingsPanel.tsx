"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { ApiError, apiFetch, type UserProfile } from "@/utils/api";

const inputClass =
	"h-11 w-full rounded-[12px] border border-[#DEDEDE] bg-white px-4 text-sm outline-none transition-colors focus:border-[#1A1A1A] disabled:opacity-60";

type Feedback = { kind: "success" | "error"; message: string };

type GdprRequestType = "EXPORT" | "DELETE";
type GdprRequestStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "REJECTED";

type GdprRequestRecord = {
	id: number;
	requestType: GdprRequestType;
	status: GdprRequestStatus;
	requestedAt: string;
	completedAt: string | null;
};

type GdprRequestsPage = {
	items: GdprRequestRecord[];
	total: number;
	page: number;
	limit: number;
	totalPages: number;
};

type AuthAccountExportResponse = UserProfile & {
	exportedAt: string;
	emailVerified: boolean;
};

type AtsGdprExportResponse = {
	exportedAt: string;
	userId: string;
	request: GdprRequestRecord;
	applications: unknown[];
	resumes: unknown[];
	notifications: unknown[];
	gdprRequests: GdprRequestRecord[];
};

function formatGdprDate(iso: string | null): string {
	if (!iso) return "—";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return iso;
	return new Intl.DateTimeFormat(undefined, {
		dateStyle: "medium",
		timeStyle: "short",
	}).format(date);
}

function formatGdprType(type: GdprRequestType): string {
	return type === "EXPORT" ? "Data export" : "Account deletion";
}

function formatGdprStatus(status: GdprRequestStatus): string {
	switch (status) {
		case "COMPLETED":
			return "Completed";
		case "PROCESSING":
			return "Processing";
		case "PENDING":
			return "Pending";
		case "REJECTED":
			return "Rejected";
	}
}

function gdprStatusBadgeClass(status: GdprRequestStatus): string {
	switch (status) {
		case "COMPLETED":
			return "border-emerald-200 bg-emerald-50 text-emerald-700";
		case "REJECTED":
			return "border-red-200 bg-red-50 text-red-700";
		case "PROCESSING":
		case "PENDING":
			return "border-amber-200 bg-amber-50 text-amber-800";
	}
}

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

	const [exportBusy, setExportBusy] = useState(false);
	const [exportFeedback, setExportFeedback] = useState<Feedback | null>(null);
	const [gdprHistory, setGdprHistory] = useState<GdprRequestRecord[]>([]);
	const [gdprHistoryLoading, setGdprHistoryLoading] = useState(true);
	const [gdprHistoryError, setGdprHistoryError] = useState("");
	const [gdprHistoryReloadKey, setGdprHistoryReloadKey] = useState(0);

	useEffect(() => {
		let cancelled = false;
		async function loadGdprHistory() {
			try {
				const data = await apiFetch<GdprRequestsPage>("/api/ats/gdpr/requests?page=1&limit=10");
				if (!cancelled) {
					setGdprHistory(data.items);
					setGdprHistoryError("");
				}
			} catch (error) {
				if (!cancelled) {
					setGdprHistoryError(
						error instanceof ApiError ? error.message : "Could not load GDPR request history."
					);
				}
			} finally {
				if (!cancelled) {
					setGdprHistoryLoading(false);
				}
			}
		}
		void loadGdprHistory();
		return () => {
			cancelled = true;
		};
	}, [gdprHistoryReloadKey]);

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

	async function downloadMyData() {
		setExportFeedback(null);
		setExportBusy(true);
		try {
			// Export ATS records first so auth-api only sends the confirmation email once ATS export succeeds.
			const atsData = await apiFetch<AtsGdprExportResponse>("/api/ats/gdpr/export", {
				method: "POST",
			});
			setGdprHistory(atsData.gdprRequests.slice(0, 10));
			setGdprHistoryError("");
			setGdprHistoryLoading(false);

			const accountData = await apiFetch<AuthAccountExportResponse>("/api/auth/me/export");

			const exportedAt = new Date().toISOString();
			const bundle = {
				exportedAt,
				account: accountData,
				ats: {
					exportedAt: atsData.exportedAt,
					request: atsData.request,
					applications: atsData.applications,
					resumes: atsData.resumes,
					notifications: atsData.notifications,
					gdprRequests: atsData.gdprRequests,
				},
			};

			const blob = new Blob([JSON.stringify(bundle, null, 2)], {
				type: "application/json",
			});
			const objectUrl = URL.createObjectURL(blob);
			try {
				const link = document.createElement("a");
				link.href = objectUrl;
				link.download = `ats-personal-data-${exportedAt.slice(0, 10)}.json`;
				document.body.appendChild(link);
				link.click();
				link.remove();
			} finally {
				URL.revokeObjectURL(objectUrl);
			}

			setExportFeedback({
				kind: "success",
				message: "Your personal data export has been downloaded. A confirmation email has been sent to your address.",
			});
		} catch (error) {
			setExportFeedback({
				kind: "error",
				message: error instanceof ApiError ? error.message : "Could not export your personal data.",
			});
		} finally {
			setExportBusy(false);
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
				subtitle="Manage your sign-in email, password, data privacy, and account."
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

			<section className="space-y-4 rounded-[20px] border border-[#E5E5E5] bg-white p-6">
				<div className="flex flex-wrap items-start justify-between gap-4">
					<div className="max-w-xl space-y-1">
						<h2 className="text-lg font-bold text-[#1A1A1A]">Data privacy &amp; export</h2>
						<p className="text-sm text-[#1A1A1A]/60">
							Download a readable JSON copy of your personal account profile, job applications, cover letters, resume
							metadata, notifications, and GDPR request history. Passwords, session tokens, and internal recruiter
							evaluations are never included. Read our{" "}
							<Link
								href="/privacy"
								className="font-semibold text-[#1A1A1A] underline underline-offset-2 hover:opacity-80"
							>
								Privacy Policy
							</Link>
							.
						</p>
					</div>
					<button
						type="button"
						onClick={downloadMyData}
						disabled={exportBusy || !user}
						className="h-10 shrink-0 cursor-pointer rounded-[12px] bg-[#1A1A1A] px-5 text-sm font-semibold text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
					>
						{exportBusy ? "Preparing export..." : "Download My Data (JSON)"}
					</button>
				</div>

				<FeedbackMessage feedback={exportFeedback} />

				<div className="space-y-3 border-t border-[#EDEDED] pt-4">
					<h3 className="text-sm font-semibold text-[#1A1A1A]">Recent GDPR requests</h3>
					{gdprHistoryLoading ? (
						<p className="text-sm text-[#1A1A1A]/60">Loading GDPR request history...</p>
					) : gdprHistoryError ? (
						<div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-red-200 bg-red-50/50 px-4 py-3">
							<p role="alert" className="text-sm text-red-600">
								{gdprHistoryError}
							</p>
							<button
								type="button"
								onClick={() => {
									setGdprHistoryLoading(true);
									setGdprHistoryError("");
									setGdprHistoryReloadKey((key) => key + 1);
								}}
								className="h-8 cursor-pointer rounded-[10px] border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
							>
								Retry
							</button>
						</div>
					) : gdprHistory.length === 0 ? (
						<p className="text-sm text-[#1A1A1A]/60">
							No data export or privacy requests yet. Your completed exports will appear here.
						</p>
					) : (
						<ul className="divide-y divide-[#EDEDED] rounded-[12px] border border-[#E5E5E5]">
							{gdprHistory.map((item) => (
								<li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
									<div className="space-y-0.5">
										<p className="font-semibold text-[#1A1A1A]">{formatGdprType(item.requestType)}</p>
										<p className="text-xs text-[#1A1A1A]/60">
											Requested {formatGdprDate(item.requestedAt)}
											{item.completedAt ? ` · Completed ${formatGdprDate(item.completedAt)}` : ""}
										</p>
									</div>
									<span
										className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${gdprStatusBadgeClass(item.status)}`}
									>
										{formatGdprStatus(item.status)}
									</span>
								</li>
							))}
						</ul>
					)}
				</div>
			</section>

			<section className="space-y-4 rounded-[20px] border border-red-200 bg-red-50/50 p-6">
				<div className="flex flex-wrap items-start justify-between gap-4">
					<div className="max-w-xl space-y-2">
						<h2 className="text-lg font-bold text-red-700">Delete account</h2>
						<p className="text-sm text-red-900/75">
							Permanently erase your account and personal data under GDPR. This action cannot be undone, and a
							confirmation email will be sent once completed.
						</p>
						<ul className="list-disc space-y-1 pl-5 text-xs text-red-900/70">
							<li>
								<span className="font-semibold text-red-900">Permanently erased:</span> account profile, login
								credentials, active sessions and tokens, uploaded resume PDFs, profile avatar, job applications,
								notifications, and GDPR request history.
							</li>
							<li>
								<span className="font-semibold text-red-900">Anonymized for compliance:</span> system audit logs,
								activity trails, and historical status-change records have your user identifier removed while job
								postings remain intact.
							</li>
						</ul>
					</div>
					<button
						type="button"
						onClick={() => {
							setDeletePassword("");
							setDeleteError("");
							setDeleteOpen(true);
						}}
						className="h-10 shrink-0 cursor-pointer rounded-[12px] bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700"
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
								Enter your current password to permanently delete <span className="font-semibold">{user?.email}</span>,
								including your resumes, applications, avatar, and notifications. Audit and activity logs will be
								anonymized.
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
