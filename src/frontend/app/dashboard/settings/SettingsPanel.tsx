"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { ApiError, apiFetch, type UserProfile } from "@/utils/api";
import Badge, { type BadgeTone } from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import FeedbackMessage, { type Feedback } from "@/components/ui/FeedbackMessage";
import Input from "@/components/ui/Input";
import SectionCard from "@/components/ui/SectionCard";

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

const gdprStatusMeta: Record<GdprRequestStatus, { label: string; tone: BadgeTone }> = {
	COMPLETED: { label: "Completed", tone: "success" },
	REJECTED: { label: "Rejected", tone: "danger" },
	PROCESSING: { label: "Processing", tone: "warning" },
	PENDING: { label: "Pending", tone: "warning" },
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
				subtitle="Manage your sign-in email, password, data privacy, and account."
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
						<Button size="sm" type="submit" disabled={emailBusy || !user}>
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
						<Button size="sm" type="submit" disabled={passwordBusy}>
							{passwordBusy ? "Saving..." : "Change password"}
						</Button>
					</div>
				</form>
			</SectionCard>

			<SectionCard
				title="Data privacy & export"
				description={
					<>
						Download a readable JSON copy of your personal account profile, job applications, cover letters, resume
						metadata, notifications, and GDPR request history. Passwords, session tokens, and internal recruiter
						evaluations are never included. Read our{" "}
						<Link href="/privacy" className="font-semibold text-primary underline underline-offset-2 hover:opacity-80">
							Privacy Policy
						</Link>
						.
					</>
				}
				action={
					<Button size="sm" type="button" onClick={downloadMyData} disabled={exportBusy || !user} className="shrink-0">
						{exportBusy ? "Preparing export..." : "Download My Data (JSON)"}
					</Button>
				}
			>
				<FeedbackMessage kind={exportFeedback?.kind}>{exportFeedback?.message}</FeedbackMessage>

				<div className="space-y-3 border-t border-primary/15 pt-4">
					<h3 className="text-sm font-semibold text-primary-dark">Recent GDPR requests</h3>
					{gdprHistoryLoading ? (
						<FeedbackMessage kind="info">Loading GDPR request history...</FeedbackMessage>
					) : gdprHistoryError ? (
						<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/50 px-4 py-3">
							<FeedbackMessage>{gdprHistoryError}</FeedbackMessage>
							<Button
								size="xs"
								variant="dangerOutline"
								type="button"
								onClick={() => {
									setGdprHistoryLoading(true);
									setGdprHistoryError("");
									setGdprHistoryReloadKey((key) => key + 1);
								}}
							>
								Retry
							</Button>
						</div>
					) : gdprHistory.length === 0 ? (
						<p className="text-sm text-primary-dark/70">
							No data export or privacy requests yet. Your completed exports will appear here.
						</p>
					) : (
						<ul className="divide-y divide-primary/15 rounded-xl border border-primary/20">
							{gdprHistory.map((item) => {
								const meta = gdprStatusMeta[item.status];
								return (
									<li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
										<div className="space-y-0.5">
											<p className="font-semibold text-primary-dark">{formatGdprType(item.requestType)}</p>
											<p className="text-xs text-primary-dark/70">
												Requested {formatGdprDate(item.requestedAt)}
												{item.completedAt ? ` · Completed ${formatGdprDate(item.completedAt)}` : ""}
											</p>
										</div>
										<Badge tone={meta.tone}>{meta.label}</Badge>
									</li>
								);
							})}
						</ul>
					)}
				</div>
			</SectionCard>

			<SectionCard title="Delete account" danger>
				<div className="flex flex-wrap items-start justify-between gap-4">
					<div className="max-w-xl space-y-2">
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
					<Button
						size="sm"
						variant="danger"
						type="button"
						className="shrink-0"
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
					description={
						<>
							Enter your current password to permanently delete{" "}
							<span className="font-semibold">{user?.email}</span>, including your resumes, applications, avatar,
							and notifications. Audit and activity logs will be anonymized.
						</>
					}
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
