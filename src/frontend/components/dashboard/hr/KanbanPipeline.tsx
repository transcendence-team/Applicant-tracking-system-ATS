"use client";
import {
	Suspense,
	useCallback,
	useEffect,
	useRef,
	useState,
	type DragEvent,
	type FormEvent,
} from "react";
import Avatar from "@/components/ui/Avatar";
import Button, { buttonStyles } from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import FeedbackMessage, { type Feedback } from "@/components/ui/FeedbackMessage";
import Modal from "@/components/ui/Modal";
import ProgressBar from "@/components/ui/ProgressBar";
import Select from "@/components/ui/Select";
import Textarea from "@/components/ui/Textarea";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
import Badge, { CountBadge, type BadgeTone } from "@/components/ui/Badge";
import { useAuth } from "@/hooks/useAuth";
import {
	useSocket,
	type AiAnalysisEventPayload,
	type Recommendation,
	type SkillMatchType,
} from "@/hooks/useSocket";
import {
	ApiError,
	apiFetch,
	userDisplayName,
	userInitials,
	type UserProfile,
} from "@/utils/api";
import {
	analyzeApplication,
	fetchApplicationsPage,
	fetchApplicationById,
	fetchStatuses,
	moveApplicationStatus,
	openOrDownloadResume,
	reanalyzeApplication,
	type AiAnalysisItem,
	type ApplicationDetail,
	type ApplicationItem,
	type ApplicationStatusItem,
} from "@/utils/applicationPipeline";
import { getJobs, type Job } from "@/utils/jobs";
import { FilterField, filterControl } from "@/components/ui/FilterBar";
import Pagination from "@/components/ui/Pagination";
import JobFilterBar, { setJobFilter } from "@/components/dashboard/JobFilterBar";
import { buildCleanSearchParams } from "@/utils/pagination";

const BOARD_QUERY_KEYS = [
	"page",
	"q",
	"location",
	"employmentType",
	"workArrangement",
	"salaryMin",
	"salaryMax",
	"jobId",
	"statusId",
	"recommendation",
	"dateFrom",
	"dateTo",
	"sortBy",
	"order",
] as const;

const stageTones: Record<string, BadgeTone> = {
	Applied: "outline",
	Screening: "primary",
	Interview: "warning",
	Offer: "success",
	Hired: "success",
	Rejected: "danger",
	Withdrawn: "neutral",
};

function formatStageName(name: string): string {
	return name === "Screening" ? "Reviewing" : name;
}

function StageBadge({ name }: { name: string }) {
	return <Badge tone={stageTones[name] ?? "neutral"}>{formatStageName(name)}</Badge>;
}

const ratings: Record<Recommendation, { label: string; tone: BadgeTone }> = {
	STRONG_MATCH: { label: "Strong match", tone: "success" },
	MATCH: { label: "Match", tone: "primary" },
	PARTIAL_MATCH: { label: "Partial match", tone: "warning" },
	NO_MATCH: { label: "No match", tone: "danger" },
};

const recommendationOptions = [
	{ value: "ALL", label: "All AI ratings" },
	...Object.entries(ratings).map(([value, { label }]) => ({ value, label })),
	{ value: "NOT_ANALYZED", label: "Not analyzed" },
];

function safeExternalUrl(raw?: string | null): string | null {
	if (!raw) return null;
	const trimmed = raw.trim();
	if (!trimmed) return null;
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === "http:" || parsed.protocol === "https:") {
			return parsed.href;
		}
		return null;
	} catch {
		return null;
	}
}

const skillTones: Record<SkillMatchType, BadgeTone> = {
	EXACT: "success",
	RELATED: "warning",
	MISSING: "danger",
};

function numericScore(score: number | string | null | undefined): number | null {
	if (score === null || score === undefined) return null;
	const n = typeof score === "number" ? score : Number(score);
	return Number.isFinite(n) ? Math.round(n) : null;
}

function analysisFromEvent(payload: AiAnalysisEventPayload): AiAnalysisItem {
	return {
		id: payload.analysisId,
		applicationId: payload.applicationId,
		analysisStatus: payload.status,
		matchScore: payload.matchScore ?? null,
		recommendation: payload.recommendation ?? null,
		summary: payload.summary ?? null,
		completedAt: payload.status === "COMPLETED" ? payload.timestamp : null,
		skillMatches: payload.skillMatches?.map((s) => ({
			skillId: s.skillId,
			matchType: s.matchType,
			skillName: s.skillName,
			skill: { id: s.skillId, name: s.skillName },
		})),
	};
}

function KanbanPipelineContent() {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const { loading: authLoading, isStaff } = useAuth();
	const { connected, onSocketEvent, subscribeJob, unsubscribeJob } = useSocket();
	const hasTextSearch = Boolean(searchParams.get("q") || searchParams.get("location"));
	const queryString = searchParams.toString();
	const queryStringRef = useRef(queryString);
	useEffect(() => {
		queryStringRef.current = queryString;
	}, [queryString]);
	const boardQueryParams = new URLSearchParams();
	for (const key of BOARD_QUERY_KEYS) {
		const value = searchParams.get(key);
		if (value) boardQueryParams.set(key, value);
	}
	const boardQueryString = boardQueryParams.toString();

	const jobIdParam = searchParams.get("jobId");
	const selectedJobId =
		jobIdParam && /^\d+$/.test(jobIdParam) ? Number(jobIdParam) : null;
	const page = Math.max(1, Number(searchParams.get("page")) || 1);
	const recommendationParam = searchParams.get("recommendation");
	const recFilter = recommendationOptions.find(({ value }) => value === recommendationParam)?.value ?? "ALL";

	const [jobs, setJobs] = useState<Job[]>([]);
	const [statuses, setStatuses] = useState<ApplicationStatusItem[]>([]);
	const [applications, setApplications] = useState<ApplicationItem[]>([]);
	const [total, setTotal] = useState(0);
	const [totalPages, setTotalPages] = useState(1);
	const [profiles, setProfiles] = useState<Record<string, UserProfile>>({});
	const requestedProfilesRef = useRef<Set<string>>(new Set());
	const boardRequestRef = useRef(0);

	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [feedback, setFeedback] = useState<Feedback | null>(null);

	const [draggingId, setDraggingId] = useState<number | null>(null);
	const [dragOverStatusId, setDragOverStatusId] = useState<number | null>(null);
	const [movingId, setMovingId] = useState<number | null>(null);

	const [drawerDetail, setDrawerDetail] = useState<ApplicationDetail | null>(null);
	const [drawerLoading, setDrawerLoading] = useState(false);
	const [drawerTargetStatusId, setDrawerTargetStatusId] = useState<number | "">("");
	const [drawerComment, setDrawerComment] = useState("");
	const [analyzingId, setAnalyzingId] = useState<number | null>(null);
	const deepLinkHandledRef = useRef(false);
	const drawerIdRef = useRef<number | null>(null);
	const drawerRequest = useRef(0);

	const closeDrawer = useCallback(() => {
		drawerIdRef.current = null;
		drawerRequest.current++;
		setDrawerDetail(null);
		setDrawerLoading(false);
		setDrawerComment("");
		setDrawerTargetStatusId("");
	}, []);

	const ensureProfiles = useCallback((userIds: string[]) => {
		const missing = [...new Set(userIds)].filter(
			(id) => id && !requestedProfilesRef.current.has(id)
		);
		if (missing.length === 0) return;

		for (const id of missing) {
			requestedProfilesRef.current.add(id);
			apiFetch<UserProfile>(`/api/auth/users/${id}`)
				.then((profile) => {
					setProfiles((prev) => ({ ...prev, [id]: profile }));
				})
				.catch(() => {
					// User may have been deleted; leave fallback display
				});
		}
	}, []);

	const loadBoard = useCallback(
		async (isCurrent: () => boolean = () => true, showLoading = true) => {
			const source = new URLSearchParams(boardQueryString);
			const { params, validationError } = buildCleanSearchParams(source, BOARD_QUERY_KEYS);
			if (validationError) {
				setError(validationError);
				setLoading(false);
				return;
			}
			const requestId = ++boardRequestRef.current;
			if (showLoading) setLoading(true);
			try {
				params.set("limit", "25");
				params.set("excludeStatus", "Withdrawn");

				const [statusList, result] = await Promise.all([
					fetchStatuses(),
					fetchApplicationsPage(params),
				]);
				if (!isCurrent() || requestId !== boardRequestRef.current) return;
				const lastPage = Math.max(1, result.totalPages);
				setStatuses(statusList);
				setApplications(result.items);
				setTotal(result.total);
				setTotalPages(lastPage);
				ensureProfiles(result.items.map((a) => a.userId));
				setError("");
				if (page > lastPage) {
					const corrected = new URLSearchParams(queryStringRef.current);
					if (lastPage <= 1) corrected.delete("page");
					else corrected.set("page", String(lastPage));
					const qs = corrected.toString();
					router.replace(qs ? `${pathname}?${qs}` : pathname);
				}
			} catch (err) {
				if (isCurrent() && requestId === boardRequestRef.current) {
					setError(
						err instanceof ApiError
							? err.message
							: "Could not load applications pipeline."
					);
				}
			} finally {
				if (isCurrent() && requestId === boardRequestRef.current) setLoading(false);
			}
		},
		[boardQueryString, ensureProfiles, page, pathname, router]
	);

	useEffect(() => {
		if (authLoading || !isStaff) return;
		let cancelled = false;

		getJobs({ auth: true })
			.then((list) => {
				if (!cancelled) setJobs(list);
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	}, [authLoading, isStaff]);

	useEffect(() => {
		if (!isStaff || selectedJobId === null) return;
		void subscribeJob(selectedJobId);
		return () => {
			void unsubscribeJob(selectedJobId);
		};
	}, [isStaff, selectedJobId, subscribeJob, unsubscribeJob]);

	useEffect(() => {
		if (authLoading || !isStaff) return;
		let active = true;
		const timer = window.setTimeout(
			() => void loadBoard(() => active, true),
			hasTextSearch ? 250 : 0,
		);
		return () => {
			active = false;
			window.clearTimeout(timer);
		};
	}, [authLoading, hasTextSearch, isStaff, loadBoard]);

	const loadDrawer = useCallback(
		async (applicationId: number, refresh = false) => {
			if (refresh && drawerIdRef.current !== applicationId) return;
			const request = ++drawerRequest.current;
			drawerIdRef.current = applicationId;
			if (!refresh) {
				setDrawerDetail(null);
				setDrawerComment("");
				setDrawerTargetStatusId("");
			}
			setDrawerLoading(true);
			try {
				const detail = await fetchApplicationById(applicationId);
				if (request !== drawerRequest.current) return;
				setDrawerDetail(detail);
				const idsToFetch = [
					detail.userId,
					...detail.history
						.map((h) => h.changedBy)
						.filter((id): id is string => Boolean(id)),
				];
				ensureProfiles(idsToFetch);
			} catch (err) {
				if (request !== drawerRequest.current) return;
				if (!refresh || (err instanceof ApiError && err.status === 404)) closeDrawer();
				setFeedback({
					kind: "error",
					message:
						err instanceof ApiError
							? err.message
							: "Could not load application details.",
				});
			} finally {
				if (request === drawerRequest.current) setDrawerLoading(false);
			}
		},
		[closeDrawer, ensureProfiles]
	);

	useEffect(() => {
		if (authLoading || !isStaff || deepLinkHandledRef.current) return;
		const appIdParam = searchParams.get("applicationId");
		if (appIdParam && /^\d+$/.test(appIdParam)) {
			deepLinkHandledRef.current = true;
			const nextParams = new URLSearchParams(searchParams.toString());
			nextParams.delete("applicationId");
			const qs = nextParams.toString();
			router.replace(qs ? `/dashboard/applications?${qs}` : "/dashboard/applications");
			const id = Number(appIdParam);
			void Promise.resolve().then(() => loadDrawer(id));
		}
	}, [authLoading, isStaff, searchParams, router, loadDrawer]);

	useEffect(() => {
		if (!isStaff) return;

		const offCreated = onSocketEvent("application:created", (payload) => {
			if (selectedJobId !== null && payload.jobId !== selectedJobId) return;
			void loadBoard(() => true, false);
		});

		const refreshApplication = ({ applicationId }: { applicationId: number }) => {
			void loadBoard(() => true, false);
			void loadDrawer(applicationId, true);
		};
		const offMoved = onSocketEvent("application:moved", refreshApplication);
		const offWithdrawn = onSocketEvent("application:withdrawn", refreshApplication);
		const offDeleted = onSocketEvent("application:deleted", ({ applicationId, userId }) => {
			if (drawerIdRef.current === applicationId) closeDrawer();
			setApplications((prev) => prev.filter((item) => item.id !== applicationId));
			setProfiles((prev) => {
				const next = { ...prev };
				delete next[userId];
				return next;
			});
			void loadBoard(() => true, false);
		});

		const applyAiEvent = (payload: AiAnalysisEventPayload) => {
			const latest = analysisFromEvent(payload);
			setApplications((prev) =>
				prev.map((app) =>
					app.id === payload.applicationId
						? { ...app, aiAnalyses: [latest] }
						: app
				)
			);
			setDrawerDetail((prev) =>
				prev && prev.id === payload.applicationId
					? { ...prev, aiAnalyses: [latest] }
					: prev
			);
			void loadBoard(() => true, false);
		};

		const offAiStarted = onSocketEvent("ai:analysis_started", applyAiEvent);
		const offAiReady = onSocketEvent("ai:analysis_ready", applyAiEvent);
		const offAiFailed = onSocketEvent("ai:analysis_failed", applyAiEvent);

		return () => {
			offCreated();
			offMoved();
			offWithdrawn();
			offDeleted();
			offAiStarted();
			offAiReady();
			offAiFailed();
		};
	}, [isStaff, onSocketEvent, selectedJobId, loadBoard, loadDrawer, closeDrawer]);

	async function performMove(
		app: ApplicationItem,
		targetStatusId: number,
		comment?: string
	) {
		const targetStatus = statuses.find((s) => s.id === targetStatusId);
		if (!targetStatus) return;

		if (app.statusId === targetStatusId) return;
		if (app.status.name === "Withdrawn" || targetStatus.name === "Withdrawn") {
			setFeedback({
				kind: "error",
				message: "Withdrawn applications cannot be moved, and staff cannot move cards into Withdrawn.",
			});
			return;
		}

		setMovingId(app.id);
		setFeedback(null);
		try {
			const trimmedComment = comment?.trim();
			const updated = await moveApplicationStatus(app.id, {
				statusId: targetStatusId,
				version: app.version,
				...(trimmedComment ? { comment: trimmedComment } : {}),
			});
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
			if (drawerIdRef.current === app.id) {
				setDrawerComment((draft) => draft === comment ? "" : draft);
				setDrawerTargetStatusId("");
				void loadDrawer(app.id, true);
			}
			void loadBoard(() => true, false);
			setFeedback({
				kind: "success",
				message: `Moved application #${app.id} to ${formatStageName(targetStatus.name)}.`,
			});
		} catch (err) {
			if (err instanceof ApiError && err.code === "VERSION_CONFLICT") {
				await loadBoard(() => true, false);
				void loadDrawer(app.id, true);
				setFeedback({
					kind: "error",
					message: "This application was updated by another recruiter. The board has been refreshed.",
				});
			} else {
				setFeedback({
					kind: "error",
					message:
						err instanceof ApiError
							? err.message
							: "Could not move application.",
				});
			}
		} finally {
			setMovingId(null);
		}
	}

	function handleDragStart(e: DragEvent<HTMLDivElement>, app: ApplicationItem) {
		setDraggingId(app.id);
		e.dataTransfer.setData("text/plain", String(app.id));
		e.dataTransfer.effectAllowed = "move";
	}

	function handleColumnDragOver(
		e: DragEvent<HTMLDivElement>,
		column: ApplicationStatusItem
	) {
		e.preventDefault();
		e.dataTransfer.dropEffect = "move";
		if (dragOverStatusId !== column.id) {
			setDragOverStatusId(column.id);
		}
	}

	function handleColumnDrop(
		e: DragEvent<HTMLDivElement>,
		column: ApplicationStatusItem
	) {
		e.preventDefault();
		setDragOverStatusId(null);
		const rawId = e.dataTransfer.getData("text/plain");
		const appId = draggingId ?? (rawId ? Number(rawId) : null);
		setDraggingId(null);
		if (!appId) return;
		const app = applications.find((a) => a.id === appId);
		if (!app) return;
		void performMove(app, column.id);
	}

	async function handleRunAiAnalysis(appId: number, force: boolean) {
		setAnalyzingId(appId);
		setFeedback(null);
		try {
			const analysis = force
				? await reanalyzeApplication(appId)
				: await analyzeApplication(appId);
			setDrawerDetail((prev) =>
				prev && prev.id === appId ? { ...prev, aiAnalyses: [analysis] } : prev
			);
			setApplications((prev) =>
				prev.map((a) => (a.id === appId ? { ...a, aiAnalyses: [analysis] } : a))
			);
			setFeedback({
				kind: "success",
				message: force
					? "AI re-analysis queued. Results will appear automatically."
					: "AI resume analysis queued. Results will appear automatically.",
			});
		} catch (err) {
			if (
				err instanceof ApiError &&
				(err.code === "ALREADY_ANALYZED" || err.code === "ANALYSIS_IN_PROGRESS")
			) {
				void loadDrawer(appId, true);
				void loadBoard(() => true, false);
			}
			setFeedback({
				kind: "error",
				message:
					err instanceof ApiError
						? err.message
						: "Could not start AI analysis.",
			});
		} finally {
			setAnalyzingId(null);
		}
	}

	async function handleDrawerMoveSubmit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		if (!drawerDetail || drawerTargetStatusId === "") return;
		await performMove(drawerDetail, Number(drawerTargetStatusId), drawerComment);
	}

	if (!authLoading && !isStaff) {
		return (
			<div className="bg-white rounded-[24px] p-10 border border-primary/15 max-w-xl">
				<h1 className="text-2xl font-bold text-primary-dark">Access restricted</h1>
				<p className="text-sm text-primary-dark/70 mt-2">
					The Kanban pipeline is available to HR recruiters and administrators only.
				</p>
				<Link
					href="/dashboard"
					className={buttonStyles("primary", "sm") + " mt-5"}
				>
					Back to dashboard
				</Link>
			</div>
		);
	}

	const sortedStatuses = [...statuses].sort((a, b) => a.position - b.position);
	const boardColumns = sortedStatuses.filter((status) => status.name !== "Withdrawn");
	const statusNameById = new Map(sortedStatuses.map((status) => [status.id, formatStageName(status.name)]));

	const query = (searchParams.get("candidate") ?? "").trim().toLowerCase();
	const filteredApplications = applications.filter((app) => {
		if (app.status.name === "Withdrawn") return false;
		if (!query) return true;
		const candidate = profiles[app.userId];
		const candidateName = candidate ? userDisplayName(candidate).toLowerCase() : "";
		const candidateEmail = candidate?.email.toLowerCase() ?? "";
		return (
			candidateName.includes(query) ||
			candidateEmail.includes(query) ||
			app.job.title.toLowerCase().includes(query) ||
			String(app.id).includes(query)
		);
	});
	const selectedJob =
		selectedJobId !== null ? jobs.find((j) => j.id === selectedJobId) ?? null : null;

	const stageOptions = boardColumns.map(({ id, name }) => ({ value: id, label: formatStageName(name) }));
	const profile = drawerDetail && profiles[drawerDetail.userId];
	const resume = drawerDetail?.resume;
	const analysis = drawerDetail?.aiAnalyses?.[0];
	const running = analysis?.analysisStatus === "PENDING" || analysis?.analysisStatus === "PROCESSING";
	const match = numericScore(analysis?.matchScore);
	const rating = analysis?.recommendation && ratings[analysis.recommendation];
	const notice = feedback && (
		<FeedbackMessage kind={feedback.kind} className="mb-4" onDismiss={() => setFeedback(null)}>
			{feedback.message}
		</FeedbackMessage>
	);

	async function accessResume(download: boolean) {
		if (!resume) return;
		try {
			await openOrDownloadResume(resume.id, resume.originalFilename, download);
		} catch (err) {
			setFeedback({
				kind: "error",
				message: err instanceof ApiError ? err.message : `Could not ${download ? "download" : "open"} resume PDF.`,
			});
		}
	}

	return (
		<div className="h-full flex flex-col min-h-0">
			<PageHeader
				title={selectedJob ? `Pipeline · ${selectedJob.title}` : "Kanban pipeline"}
				subtitle={
					loading
						? "Loading..."
						: `${total} matching application${total === 1 ? "" : "s"} · ${connected ? "Live updates active" : "Reconnecting..."}`
				}
			/>
			<JobFilterBar
				view="kanban"
				actions={
					<Button type="button" size="xs" variant="outline" disabled={loading} onClick={() => void loadBoard()}>
						Refresh
					</Button>
				}
			>
				<FilterField label="Job posting">
					<Select
						className={filterControl}
						placeholder="All job postings"
						options={jobs.map(({ id, title }) => ({ value: id, label: title }))}
						value={selectedJobId ?? ""}
						onChange={(e) => setJobFilter("jobId", e.target.value)}
					/>
				</FilterField>
				<FilterField label="AI recommendation">
					<Select
						className={filterControl}
						options={recommendationOptions}
						value={recFilter}
						onChange={(e) => setJobFilter("recommendation", e.target.value === "ALL" ? "" : e.target.value)}
					/>
				</FilterField>
				<FilterField label="Application status">
					<Select
						className={filterControl}
						options={stageOptions}
						placeholder="All statuses"
						value={searchParams.get("statusId") ?? ""}
						onChange={(e) => setJobFilter("statusId", e.target.value)}
					/>
				</FilterField>
				<FilterField label="Applicants on this page">
					<input
						type="search"
						value={searchParams.get("candidate") ?? ""}
						onChange={(e) => setJobFilter("candidate", e.target.value)}
						placeholder="Name, email, job or ID"
						className={filterControl}
					/>
				</FilterField>
			</JobFilterBar>

			{!drawerDetail && notice}
			<FeedbackMessage className="mb-4">{error}</FeedbackMessage>

			<div className="flex-1 min-h-0 overflow-x-auto pb-2">
				{loading ? (
					<FeedbackMessage kind="info">Loading Kanban board...</FeedbackMessage>
				) : boardColumns.length === 0 ? (
					<EmptyState title="No pipeline stages configured." />
				) : (
					<div className="flex gap-4 h-full min-w-max items-stretch">
						{boardColumns.map((column) => {
							const columnApps = filteredApplications.filter(
								(app) => app.statusId === column.id
							);
							const isDropTarget = dragOverStatusId === column.id;

							return (
								<div
									key={column.id}
									onDragOver={(e) => handleColumnDragOver(e, column)}
									onDragLeave={(e) => {
										if (
											!e.currentTarget.contains(e.relatedTarget as Node) &&
											dragOverStatusId === column.id
										) {
											setDragOverStatusId(null);
										}
									}}
									onDrop={(e) => handleColumnDrop(e, column)}
									className={`w-[82vw] sm:w-80 shrink-0 rounded-[20px] p-4 flex flex-col min-h-0 border transition-colors ${
										isDropTarget
											? "bg-primary-light border-primary"
											: "bg-white border-primary/25"
									}`}
								>
									<div className="flex items-center justify-between gap-2 px-1 mb-4">
										<StageBadge name={column.name} />
										<CountBadge count={columnApps.length} />
									</div>

									<div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-0.5">
										{columnApps.length === 0 ? (
											<div className="rounded-[14px] bg-primary-light p-5 text-center text-xs text-primary-dark/70">
												No applications in this stage
											</div>
										) : (
											columnApps.map((app) => {
												const candidate = profiles[app.userId];
												const candidateLabel = candidate
													? userDisplayName(candidate)
													: `Applicant ${app.userId.slice(0, 8)}`;
												const ai = app.aiAnalyses?.[0];
												const score = numericScore(ai?.matchScore);
												const recBadge = ai?.recommendation && ratings[ai.recommendation];
												const isBusy = movingId === app.id;

												return (
													<div
														key={app.id}
														draggable
														onDragStart={(e) => handleDragStart(e, app)}
														onDragEnd={() => {
															setDraggingId(null);
															setDragOverStatusId(null);
														}}
														className={`bg-primary-light hover:inset-ring hover:inset-ring-primary/30 rounded-[14px] p-5 flex flex-col gap-3 transition-opacity ${
															draggingId === app.id ? "opacity-50" : ""
														} cursor-grab active:cursor-grabbing`}
													>
														<div
															onClick={() => void loadDrawer(app.id)}
															className="cursor-pointer"
														>
															<div className="flex items-start justify-between gap-2">
																<div className="flex min-w-0 items-center gap-2">
																	<Avatar
																		userId={app.userId}
																		initials={candidate ? userInitials(candidate) : "AP"}
																		alt={candidateLabel}
																		size="xs"
																	/>
																	<p className="text-sm font-bold text-primary-dark truncate">
																		{candidateLabel}
																	</p>
																</div>
																<span className="text-[11px] text-primary-dark/70 shrink-0">
																	#{app.id}
																</span>
															</div>
															<StageBadge name={app.status.name} />
															{candidate?.email && (
																<p className="text-xs text-primary-dark/70 truncate">
																	{candidate.email}
																</p>
															)}
															{selectedJobId === null && (
																<p className="text-xs font-medium text-primary-dark/75 mt-1 truncate">
																	{app.job.title}
																</p>
															)}
														</div>

														{/* AI Evaluation Pill */}
														<div
															onClick={() => void loadDrawer(app.id)}
															className="rounded-[10px] bg-white px-3 py-2 cursor-pointer"
														>
															{!ai ? (
																<p className="text-xs text-primary-dark/70 font-medium">
																	{app.resume ? "AI review not requested" : "No resume attached"}
																</p>
															) : ai.analysisStatus === "PENDING" ||
															  ai.analysisStatus === "PROCESSING" ? (
																<div className="flex items-center gap-2 text-xs text-primary font-medium">
																	<span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
																	AI analyzing resume...
																</div>
															) : ai.analysisStatus === "FAILED" ? (
																<p className="text-xs text-red-600 font-medium">
																	AI evaluation failed
																</p>
															) : (
																<div className="flex flex-wrap items-center justify-between gap-1.5">
																	<span className="text-xs font-bold text-primary-dark">
																		AI Score: {score !== null ? `${score}%` : "—"}
																	</span>
																	{recBadge && (
																		<Badge tone={recBadge.tone}>{recBadge.label}</Badge>
																	)}
																</div>
															)}
														</div>

														<div className="flex items-center justify-between gap-2 pt-1 border-t border-primary/15">
															<button
																type="button"
																onClick={() => void loadDrawer(app.id)}
																className="text-xs font-semibold text-primary hover:underline cursor-pointer"
															>
																Details
															</button>

															<Select
																options={stageOptions}
																aria-label={`Move application #${app.id}`}
																disabled={isBusy}
																value={String(app.statusId)}
																onChange={(e) =>
																	void performMove(app, Number(e.target.value))
																}
																className="min-w-0 text-[11px] rounded-[10px] border-2 border-primary bg-transparent px-2 py-1 font-medium text-primary-dark outline-none cursor-pointer disabled:opacity-50"
															/>
														</div>
													</div>
												);
											})
										)}
									</div>
								</div>
							);
						})}
					</div>
				)}
			</div>

			<Pagination
				page={page}
				totalPages={totalPages}
				total={total}
				loading={loading}
				ariaLabel="Application pages"
				onPageChange={(nextPage) => setJobFilter("page", nextPage <= 1 ? "" : String(nextPage))}
			/>

			{drawerDetail && (
				<Modal
					variant="drawer"
					title={profile ? userDisplayName(profile) : `Applicant ${drawerDetail.userId.slice(0, 8)}`}
					onClose={closeDrawer}
				>
					<div className="mt-2 space-y-5 [overflow-wrap:anywhere]">
						<div>
							<StageBadge name={drawerDetail.status.name} />
							<p className="mt-2 text-xs text-primary-dark/70">
								{drawerDetail.job.title} · Application #{drawerDetail.id} · Applied {new Date(drawerDetail.appliedAt).toLocaleString()}
							</p>
						</div>
						{notice}
						{drawerLoading && <FeedbackMessage kind="info">Refreshing details...</FeedbackMessage>}
						<section className="p-4 rounded-[18px] bg-primary-light space-y-2">
							<h3 className="text-xs font-semibold uppercase tracking-wide text-primary-dark/70">
								Candidate Profile
							</h3>
							<div className="flex items-start gap-3">
								<Avatar
									userId={drawerDetail.userId}
									initials={profile ? userInitials(profile) : "AP"}
									alt={profile ? userDisplayName(profile) : "Applicant"}
									size="sm"
								/>
								<div className="min-w-0 flex-1 space-y-1.5">
									{profile ? (
										<>
											<p className="text-sm font-semibold text-primary-dark">
												{profile.email}
											</p>
											<p className="text-xs text-primary-dark/70">
												{[
													profile.phone,
													profile.location,
												]
													.filter(Boolean)
													.join(" · ") || "No phone or location listed"}
											</p>
											{profile.bio && (
												<p className="text-xs text-primary-dark/80 pt-1">
													{profile.bio}
												</p>
											)}
											{(() => {
												const linkedin = safeExternalUrl(profile.linkedinUrl);
												const github = safeExternalUrl(profile.githubUrl);
												const portfolio = safeExternalUrl(profile.portfolioUrl);
												if (!linkedin && !github && !portfolio) return null;
												return (
													<div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold">
														{linkedin && (
															<a
																href={linkedin}
																target="_blank"
																rel="noopener noreferrer"
																className="text-primary hover:underline"
															>
																LinkedIn ↗
															</a>
														)}
														{github && (
															<a
																href={github}
																target="_blank"
																rel="noopener noreferrer"
																className="text-primary hover:underline"
															>
																GitHub ↗
															</a>
														)}
														{portfolio && (
															<a
																href={portfolio}
																target="_blank"
																rel="noopener noreferrer"
																className="text-primary hover:underline"
															>
																Portfolio ↗
															</a>
														)}
													</div>
												);
											})()}
										</>
									) : (
										<p className="text-xs text-primary-dark/65">
											User ID: {drawerDetail.userId}
										</p>
									)}
								</div>
							</div>
						</section>

						<section className="space-y-3 rounded-[18px] border border-primary/15 p-4">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<h3 className="text-xs font-semibold uppercase tracking-wide text-primary-dark/70">AI Resume Evaluation</h3>
								{resume && !running && (
									<Button
										type="button"
										size="xs"
										variant={analysis?.analysisStatus === "COMPLETED" ? "outline" : "primary"}
										disabled={analyzingId === drawerDetail.id}
										onClick={() => void handleRunAiAnalysis(drawerDetail.id, Boolean(analysis))}
									>
										{analyzingId === drawerDetail.id ? "Starting..." : !analysis ? "Run AI analysis"
											: analysis.analysisStatus === "FAILED" ? "Retry AI analysis" : "Re-analyze"}
									</Button>
								)}
							</div>
							{!analysis ? (
								<FeedbackMessage kind="info">
									{resume ? "Run AI analysis to evaluate this resume against the job requirements." : "No resume is attached to this application."}
								</FeedbackMessage>
							) : running ? (
								<FeedbackMessage kind="info">Evaluation is currently {analysis.analysisStatus.toLowerCase()}...</FeedbackMessage>
							) : analysis.analysisStatus === "FAILED" ? (
								<FeedbackMessage>AI evaluation failed for this resume.</FeedbackMessage>
							) : (
								<>
									{match === null ? (
										<FeedbackMessage kind="info">Match score unavailable</FeedbackMessage>
									) : (
										<ProgressBar label="Match score" value={match} />
									)}
									{rating && <Badge tone={rating.tone}>{rating.label}</Badge>}
									{analysis.summary && <p className="text-sm leading-relaxed text-primary-dark/85">{analysis.summary}</p>}
									{analysis.skillMatches && analysis.skillMatches.length > 0 && (
										<div>
											<h4 className="mb-2 text-xs font-semibold uppercase text-primary-dark/70">Skill matches</h4>
											<div className="flex flex-wrap gap-1.5">
												{analysis.skillMatches.map((skill, index) => (
													<Badge key={`${skill.skillId}-${index}`} tone={skillTones[skill.matchType]}>
														{skill.skill?.name ?? skill.skillName ?? `Skill #${skill.skillId}`} · {skill.matchType.toLowerCase()}
													</Badge>
												))}
											</div>
										</div>
									)}
								</>
							)}
						</section>

						<section className="space-y-3">
							{resume && (
								<div className="p-4 rounded-[16px] bg-primary-light flex flex-wrap items-center justify-between gap-3">
									<div className="min-w-0">
										<p className="text-xs font-semibold uppercase tracking-wide text-primary-dark/70">
											Resume
										</p>
										<p className="text-sm font-medium text-primary-dark mt-1 break-all">
											{resume.originalFilename}
										</p>
										<p className="text-xs text-primary-dark/70">
											Uploaded{" "}
											{new Date(resume.uploadedAt).toLocaleString()}
										</p>
									</div>
									<div className="flex flex-wrap items-center gap-2">
										<Button size="xs" variant="outline" onClick={() => void accessResume(false)}>View PDF</Button>
										<Button size="xs" onClick={() => void accessResume(true)}>Download</Button>
									</div>
								</div>
							)}

							{drawerDetail.coverLetter && (
								<div>
									<h3 className="text-xs font-semibold uppercase tracking-wide text-primary-dark/70 mb-1.5">
										Cover Letter
									</h3>
									<p className="text-sm text-primary-dark/85 whitespace-pre-line p-4 rounded-[16px] bg-primary-light">
										{drawerDetail.coverLetter}
									</p>
								</div>
							)}
						</section>

						{/* Move Stage with Comment */}
						{drawerDetail.status.name !== "Withdrawn" && (
							<form
								onSubmit={handleDrawerMoveSubmit}
								className="p-4 rounded-[18px] border border-primary/15 space-y-3"
							>
								<h3 className="text-xs font-semibold uppercase tracking-wide text-primary-dark/70">
									Move Stage & Add Note
								</h3>
								<div className="flex flex-wrap gap-2">
									<Select
										aria-label="Target stage"
										disabled={movingId === drawerDetail.id}
										options={stageOptions}
										value={drawerTargetStatusId || drawerDetail.statusId}
										onChange={(e) => setDrawerTargetStatusId(Number(e.target.value))}
										className={filterControl + " flex-1"}
									/>
									<Button type="submit" size="sm"
										disabled={movingId === drawerDetail.id || drawerTargetStatusId === "" || drawerTargetStatusId === drawerDetail.statusId}
									>
										{movingId === drawerDetail.id ? "Moving..." : "Move stage"}
									</Button>
								</div>
								<Textarea
									compact
									label="Internal note (optional, staff only)"
									rows={2}
									maxLength={10000}
									value={drawerComment}
									onChange={(e) => setDrawerComment(e.target.value)}
								/>
							</form>
						)}

						{drawerDetail.status.name === "Withdrawn" && drawerComment && (
							<Textarea compact readOnly label="Unsaved note — application withdrawn" value={drawerComment} />
						)}

						{/* History Timeline */}
						<section>
							<h3 className="text-xs font-semibold uppercase tracking-wide text-primary-dark/70 mb-3">
								Status History
							</h3>
							{drawerDetail.history.length === 0 ? (
								<p className="text-xs text-primary-dark/70">No history recorded yet.</p>
							) : (
								<ol className="space-y-3 border-l-2 border-primary/15 pl-4">
									{drawerDetail.history.map((entry) => {
										const fromName =
											entry.fromStatusId !== null
												? statusNameById.get(entry.fromStatusId) ??
													`Stage #${entry.fromStatusId}`
												: null;
										const toName =
											statusNameById.get(entry.toStatusId) ??
											`Stage #${entry.toStatusId}`;
										const actorProfile = entry.changedBy ? profiles[entry.changedBy] : undefined;
										const actor = entry.changedBy
											? actorProfile
												? userDisplayName(actorProfile)
												: entry.changedBy.slice(0, 8)
											: null;

										return (
											<li key={entry.id} className="relative">
												<span className="absolute -left-[21px] top-1.5 w-2.5 h-2.5 rounded-full bg-primary" />
												<p className="text-sm font-semibold text-primary-dark">
													{fromName ? `${fromName} → ${toName}` : `Applied (${toName})`}
												</p>
												<div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-primary-dark/70">
													<span>{new Date(entry.changedAt).toLocaleString()}</span>
													{entry.changedBy && actor && (
														<span className="inline-flex items-center gap-1.5">
															<span>· by</span>
															<Avatar
																userId={entry.changedBy}
																initials={actorProfile ? userInitials(actorProfile) : "ST"}
																alt={actor}
																size="xs"
															/>
															<span>{actor}</span>
														</span>
													)}
												</div>
												{entry.comment && (
													<p className="text-xs text-primary-dark/80 mt-1 p-2.5 rounded-[10px] bg-primary-light">
														{entry.comment}
													</p>
												)}
											</li>
										);
									})}
								</ol>
							)}
						</section>
					</div>
				</Modal>
			)}
		</div>
	);
}

export default function ApplicationsPipelinePage() {
	return (
		<Suspense fallback={<p className="text-primary-dark/70">Loading pipeline...</p>}>
			<KanbanPipelineContent />
		</Suspense>
	);
}
