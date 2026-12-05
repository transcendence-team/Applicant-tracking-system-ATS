"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { useSocket } from "@/hooks/useSocket";
import { ApiError } from "@/utils/api";
import {
	fetchAllApplications,
	fetchApplicationById,
	fetchStatuses,
	openOrDownloadResume,
	statusBadgeStyle,
	withdrawApplication,
	type ApplicationDetail,
	type ApplicationItem,
	type ApplicationStatusItem,
} from "@/utils/applications";
import { formatEmploymentType } from "@/utils/jobs";

export default function MyApplications() {
	const { user } = useAuth();
	const { onSocketEvent } = useSocket();
	const [applications, setApplications] = useState<ApplicationItem[]>([]);
	const [statuses, setStatuses] = useState<ApplicationStatusItem[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [selectedDetail, setSelectedDetail] = useState<ApplicationDetail | null>(null);
	const [detailLoading, setDetailLoading] = useState(false);
	const [detailError, setDetailError] = useState("");
	const [confirmWithdrawId, setConfirmWithdrawId] = useState<number | null>(null);
	const [withdrawingId, setWithdrawingId] = useState<number | null>(null);
	const [actionFeedback, setActionFeedback] = useState<{
		type: "success" | "error";
		text: string;
	} | null>(null);
	const deepLinkHandledRef = useRef(false);
	const selectedDetailIdRef = useRef<number | null>(null);

	useEffect(() => {
		selectedDetailIdRef.current = selectedDetail?.id ?? null;
	}, [selectedDetail]);

	const loadData = useCallback(async () => {
		try {
			const [apps, statusList] = await Promise.all([
				fetchAllApplications(),
				fetchStatuses(),
			]);
			setApplications(apps);
			setStatuses(statusList);
			setError("");
		} catch (err) {
			setError(
				err instanceof ApiError
					? err.message
					: "Could not load your applications."
			);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		if (!user) return;
		let cancelled = false;

		Promise.all([fetchAllApplications(), fetchStatuses()])
			.then(([apps, statusList]) => {
				if (cancelled) return;
				setApplications(apps);
				setStatuses(statusList);
				setError("");
			})
			.catch((err) => {
				if (cancelled) return;
				setError(
					err instanceof ApiError
						? err.message
						: "Could not load your applications."
				);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [user]);

	const openDetail = useCallback(async (id: number) => {
		setDetailLoading(true);
		setDetailError("");
		try {
			const detail = await fetchApplicationById(id);
			setSelectedDetail(detail);
		} catch (err) {
			setDetailError(
				err instanceof ApiError
					? err.message
					: "Could not load application details."
			);
		} finally {
			setDetailLoading(false);
		}
	}, []);

	useEffect(() => {
		if (!user || deepLinkHandledRef.current) return;
		const params = new URLSearchParams(window.location.search);
		const appIdParam = params.get("applicationId");
		if (appIdParam && /^\d+$/.test(appIdParam)) {
			deepLinkHandledRef.current = true;
			window.history.replaceState({}, "", "/dashboard/myapplications");
			const id = Number(appIdParam);
			void Promise.resolve().then(() => openDetail(id));
		}
	}, [user, openDetail]);

	useEffect(() => {
		const statusById = new Map(statuses.map((s) => [s.id, s]));

		const offMoved = onSocketEvent("application:moved", (payload) => {
			if (!user || payload.userId !== user.id) return;
			const nextStatus = statusById.get(payload.toStatusId);
			setApplications((prev) =>
				prev.map((app) =>
					app.id === payload.applicationId
						? {
								...app,
								statusId: payload.toStatusId,
								version: payload.version,
								updatedAt: payload.changedAt,
								status: nextStatus ?? {
									...app.status,
									id: payload.toStatusId,
									name: payload.toStatusName ?? app.status.name,
								},
							}
						: app
				)
			);
			if (selectedDetailIdRef.current === payload.applicationId) {
				void openDetail(payload.applicationId);
			}
		});

		const offWithdrawn = onSocketEvent("application:withdrawn", (payload) => {
			if (!user || payload.userId !== user.id) return;
			const nextStatus = statusById.get(payload.statusId);
			setApplications((prev) =>
				prev.map((app) =>
					app.id === payload.applicationId
						? {
								...app,
								statusId: payload.statusId,
								version: payload.version,
								updatedAt: payload.timestamp,
								status: nextStatus ?? {
									...app.status,
									id: payload.statusId,
									name: payload.statusName ?? "Withdrawn",
									isTerminal: true,
								},
							}
						: app
				)
			);
			if (selectedDetailIdRef.current === payload.applicationId) {
				void openDetail(payload.applicationId);
			}
		});

		return () => {
			offMoved();
			offWithdrawn();
		};
	}, [onSocketEvent, statuses, user, openDetail]);

	useEffect(() => {
		if (!selectedDetail) return;
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") setSelectedDetail(null);
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [selectedDetail]);

	async function handleWithdraw(app: ApplicationItem) {
		setWithdrawingId(app.id);
		setActionFeedback(null);
		try {
			const updated = await withdrawApplication(app.id, app.version);
			setApplications((prev) =>
				prev.map((item) =>
					item.id === app.id
						? {
								...item,
								statusId: updated.statusId,
								status: updated.status,
								version: updated.version,
								updatedAt: updated.updatedAt,
							}
						: item
				)
			);
			if (selectedDetail?.id === app.id) {
				void openDetail(app.id);
			}
			setConfirmWithdrawId(null);
			setActionFeedback({
				type: "success",
				text: `Application for "${app.job.title}" was withdrawn.`,
			});
		} catch (err) {
			if (err instanceof ApiError && err.code === "VERSION_CONFLICT") {
				await loadData();
				setActionFeedback({
					type: "error",
					text: "This application was updated by a recruiter. The list has been refreshed.",
				});
			} else {
				setActionFeedback({
					type: "error",
					text:
						err instanceof ApiError
							? err.message
							: "Could not withdraw application.",
				});
			}
		} finally {
			setWithdrawingId(null);
		}
	}

	const sortedStatuses = [...statuses].sort((a, b) => a.position - b.position);
	const pipelineStages = sortedStatuses.filter(
		(s) => !s.isTerminal || s.name === "Hired"
	);
	const statusNameById = new Map(sortedStatuses.map((s) => [s.id, s.name]));

	return (
		<div className="h-full flex flex-col">
			<PageHeader
				title="My applications"
				subtitle={
					loading
						? "Loading..."
						: `${applications.length} application${applications.length === 1 ? "" : "s"}`
				}
			/>

			{actionFeedback && (
				<div
					className={`mb-4 px-4 py-3 rounded-[14px] text-sm font-medium border ${
						actionFeedback.type === "success"
							? "bg-emerald-50 text-emerald-800 border-emerald-200"
							: "bg-red-50 text-red-700 border-red-200"
					}`}
				>
					{actionFeedback.text}
				</div>
			)}

			{detailError && (
				<div className="mb-4 px-4 py-3 rounded-[14px] text-sm bg-red-50 text-red-700 border border-red-200">
					{detailError}
				</div>
			)}

			<div className="flex-1 min-h-0 overflow-y-auto pr-1">
				{loading ? (
					<p className="text-[#1A1A1A]/70">Loading your applications...</p>
				) : error ? (
					<p className="text-red-600">{error}</p>
				) : applications.length === 0 ? (
					<div className="bg-white rounded-[24px] p-10 text-center border border-[#EDEDED]">
						<h2 className="text-xl font-semibold text-[#1A1A1A]">
							No applications yet
						</h2>
						<p className="text-sm text-[#1A1A1A]/65 mt-2">
							Explore open roles and upload your PDF resume to apply in seconds.
						</p>
						<Link
							href="/dashboard"
							className="inline-block mt-5 px-5 py-2.5 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black"
						>
							Browse open jobs
						</Link>
					</div>
				) : (
					<div className="space-y-4">
						{applications.map((app) => {
							const isTerminal = app.status.isTerminal;
							const isNegativeTerminal =
								app.status.name === "Rejected" ||
								app.status.name === "Withdrawn";
							const activeStageIndex = pipelineStages.findIndex(
								(s) => s.id === app.statusId
							);

							return (
								<div
									key={app.id}
									className="bg-white rounded-[24px] p-6 border border-[#EDEDED] flex flex-col gap-4"
								>
									<div className="flex flex-wrap items-start justify-between gap-4">
										<div className="min-w-0">
											<div className="flex flex-wrap items-center gap-2.5">
												<h2 className="text-lg font-bold text-[#1A1A1A]">
													{app.job.title}
												</h2>
												<span
													className={`px-3 py-0.5 rounded-full text-xs font-semibold border ${statusBadgeStyle(
														app.status.name
													)}`}
												>
													{app.status.name}
												</span>
											</div>
											<p className="text-xs text-[#1A1A1A]/65 mt-1">
												{[
													app.job.location ?? "Location flexible",
													app.job.employmentType
														? formatEmploymentType(app.job.employmentType)
														: null,
													`Applied ${new Date(app.appliedAt).toLocaleDateString()}`,
												]
													.filter(Boolean)
													.join(" · ")}
											</p>
											{app.resume && (
												<p className="text-xs text-[#1A1A1A]/60 mt-1">
													Resume: <span className="font-medium text-[#1A1A1A]">{app.resume.originalFilename}</span>
												</p>
											)}
										</div>

										<div className="flex flex-wrap items-center gap-2">
											<button
												type="button"
												onClick={() => void openDetail(app.id)}
												disabled={detailLoading}
												className="px-4 py-2 rounded-[12px] bg-[#EDEDED] hover:bg-[#DFDFDF] text-xs font-semibold text-[#1A1A1A] cursor-pointer"
											>
												View details & timeline
											</button>

											{!isTerminal &&
												(confirmWithdrawId === app.id ? (
													<div className="flex items-center gap-1.5">
														<button
															type="button"
															onClick={() => void handleWithdraw(app)}
															disabled={withdrawingId === app.id}
															className="px-3 py-2 rounded-[12px] bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
														>
															{withdrawingId === app.id
																? "Withdrawing..."
																: "Confirm withdraw"}
														</button>
														<button
															type="button"
															onClick={() => setConfirmWithdrawId(null)}
															className="px-3 py-2 rounded-[12px] bg-[#F5F5F5] hover:bg-[#EAEAEA] text-xs font-medium text-[#1A1A1A] cursor-pointer"
														>
															Cancel
														</button>
													</div>
												) : (
													<button
														type="button"
														onClick={() => setConfirmWithdrawId(app.id)}
														className="px-4 py-2 rounded-[12px] border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold cursor-pointer"
													>
														Withdraw
													</button>
												))}
										</div>
									</div>

									{pipelineStages.length > 0 && (
										<div className="pt-2 border-t border-[#F2F2F2] overflow-x-auto">
											<div
												className="grid gap-2 min-w-[320px]"
												style={{
													gridTemplateColumns: `repeat(${pipelineStages.length}, minmax(0, 1fr))`,
												}}
											>
												{pipelineStages.map((stage, idx) => {
													const reached =
														!isNegativeTerminal &&
														activeStageIndex >= 0 &&
														idx <= activeStageIndex;
													const current =
														!isNegativeTerminal && idx === activeStageIndex;

													return (
														<div key={stage.id} className="flex flex-col gap-1.5">
															<div
																className={`h-2 rounded-full transition-colors ${
																	isNegativeTerminal
																		? "bg-neutral-200"
																		: current
																			? "bg-[#1A1A1A]"
																			: reached
																				? "bg-emerald-500"
																				: "bg-[#EDEDED]"
																}`}
															/>
															<span
																className={`text-[11px] truncate ${
																	current
																		? "font-bold text-[#1A1A1A]"
																		: reached
																			? "font-medium text-emerald-700"
																			: "text-[#1A1A1A]/50"
																}`}
															>
																{stage.name}
															</span>
														</div>
													);
												})}
											</div>
											{isNegativeTerminal && (
												<p className="text-xs text-[#1A1A1A]/60 mt-2">
													This application is closed ({app.status.name}).
												</p>
											)}
										</div>
									)}
								</div>
							);
						})}
					</div>
				)}
			</div>

			{selectedDetail &&
				createPortal(
					<div
						onClick={() => setSelectedDetail(null)}
						className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
					>
						<div
							role="dialog"
							aria-modal="true"
							onClick={(e) => e.stopPropagation()}
							className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-8 rounded-[24px] sm:rounded-[30px] bg-white"
						>
							<button
								type="button"
								onClick={() => setSelectedDetail(null)}
								aria-label="Close"
								className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#EDEDED] hover:bg-[#D9D9D9] cursor-pointer"
							>
								✕
							</button>

							<div className="flex flex-wrap items-center gap-3 pr-10">
								<h2 className="text-2xl font-bold text-[#1A1A1A]">
									{selectedDetail.job.title}
								</h2>
								<span
									className={`px-3 py-0.5 rounded-full text-xs font-semibold border ${statusBadgeStyle(
										selectedDetail.status.name
									)}`}
								>
									{selectedDetail.status.name}
								</span>
							</div>

							<p className="text-xs text-[#1A1A1A]/65 mt-1">
								{[
									selectedDetail.job.location ?? "Location flexible",
									selectedDetail.job.employmentType
										? formatEmploymentType(selectedDetail.job.employmentType)
										: null,
									`Applied ${new Date(selectedDetail.appliedAt).toLocaleString()}`,
								]
									.filter(Boolean)
									.join(" · ")}
							</p>

							{selectedDetail.resume && (
								<div className="mt-5 p-4 rounded-[16px] bg-[#F5F5F5] flex flex-wrap items-center justify-between gap-3">
									<div className="min-w-0">
										<p className="text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/60">
											Submitted Resume
										</p>
										<p className="text-sm font-medium text-[#1A1A1A] mt-1 break-all">
											{selectedDetail.resume.originalFilename}
										</p>
										<p className="text-xs text-[#1A1A1A]/55">
											Uploaded{" "}
											{new Date(selectedDetail.resume.uploadedAt).toLocaleString()}
										</p>
									</div>
									<div className="flex items-center gap-2 shrink-0">
										<button
											type="button"
											onClick={() => {
												if (!selectedDetail.resume) return;
												void openOrDownloadResume(
													selectedDetail.resume.id,
													selectedDetail.resume.originalFilename,
													false
												).catch((err) =>
													setDetailError(
														err instanceof ApiError
															? err.message
															: "Could not open resume PDF."
													)
												);
											}}
											className="px-3 py-1.5 rounded-[10px] bg-white border border-[#DEDEDE] hover:bg-[#EDEDED] text-xs font-semibold text-[#1A1A1A] cursor-pointer"
										>
											View PDF
										</button>
										<button
											type="button"
											onClick={() => {
												if (!selectedDetail.resume) return;
												void openOrDownloadResume(
													selectedDetail.resume.id,
													selectedDetail.resume.originalFilename,
													true
												).catch((err) =>
													setDetailError(
														err instanceof ApiError
															? err.message
															: "Could not download resume PDF."
													)
												);
											}}
											className="px-3 py-1.5 rounded-[10px] bg-[#1A1A1A] hover:bg-black text-white text-xs font-semibold cursor-pointer"
										>
											Download
										</button>
									</div>
								</div>
							)}

							{selectedDetail.coverLetter && (
								<div className="mt-5">
									<h3 className="text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/60 mb-1.5">
										Cover Letter
									</h3>
									<p className="text-sm text-[#1A1A1A]/85 whitespace-pre-line p-4 rounded-[16px] bg-[#F5F5F5]">
										{selectedDetail.coverLetter}
									</p>
								</div>
							)}

							<div className="mt-6">
								<h3 className="text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/60 mb-3">
									Status Timeline
								</h3>
								{selectedDetail.history.length === 0 ? (
									<p className="text-sm text-[#1A1A1A]/60">
										No status transitions recorded yet.
									</p>
								) : (
									<ol className="space-y-3 border-l-2 border-[#EDEDED] pl-4">
										{selectedDetail.history.map((entry) => {
											const fromName =
												entry.fromStatusId !== null
													? statusNameById.get(entry.fromStatusId) ??
														`Stage #${entry.fromStatusId}`
													: null;
											const toName =
												statusNameById.get(entry.toStatusId) ??
												`Stage #${entry.toStatusId}`;

											return (
												<li key={entry.id} className="relative">
													<span className="absolute -left-[21px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#1A1A1A]" />
													<p className="text-sm font-semibold text-[#1A1A1A]">
														{fromName ? `${fromName} → ${toName}` : `Submitted (${toName})`}
													</p>
													<p className="text-xs text-[#1A1A1A]/60">
														{new Date(entry.changedAt).toLocaleString()}
													</p>
												</li>
											);
										})}
									</ol>
								)}
							</div>

							{!selectedDetail.status.isTerminal && (
								<div className="mt-6 pt-5 border-t border-[#EDEDED] flex justify-end">
									<button
										type="button"
										onClick={() => void handleWithdraw(selectedDetail)}
										disabled={withdrawingId === selectedDetail.id}
										className="px-4 py-2 rounded-[12px] bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
									>
										{withdrawingId === selectedDetail.id
											? "Withdrawing..."
											: "Withdraw application"}
									</button>
								</div>
							)}
						</div>
					</div>,
					document.body
				)}
		</div>
	);
}
