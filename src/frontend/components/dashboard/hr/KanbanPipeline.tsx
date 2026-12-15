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
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
import Tag from "@/components/ui/Tag";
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
	statusBadgeStyle,
	type AiAnalysisItem,
	type ApplicationDetail,
	type ApplicationItem,
	type ApplicationStatusItem,
} from "@/utils/applicationPipeline";
import {
	EMPLOYMENT_TYPES,
	formatEmploymentType,
	getJobs,
	workArrangementLabels,
	type Job,
} from "@/utils/jobs";
import Pagination from "@/components/ui/Pagination";
import { buildCleanSearchParams, sanitizeSalaryInput } from "@/utils/pagination";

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

type RecommendationFilter = "ALL" | Recommendation | "NOT_ANALYZED";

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

function recommendationBadge(rec: Recommendation | null): {
	label: string;
	className: string;
} | null {
	switch (rec) {
		case "STRONG_MATCH":
			return {
				label: "Strong match",
				className: "bg-emerald-100 text-emerald-800 border-emerald-200",
			};
		case "MATCH":
			return {
				label: "Match",
				className: "bg-blue-100 text-blue-800 border-blue-200",
			};
		case "PARTIAL_MATCH":
			return {
				label: "Partial match",
				className: "bg-amber-100 text-amber-800 border-amber-200",
			};
		case "NO_MATCH":
			return {
				label: "No match",
				className: "bg-red-100 text-red-800 border-red-200",
			};
		default:
			return null;
	}
}

function skillMatchClass(matchType: SkillMatchType): string {
	switch (matchType) {
		case "EXACT":
			return "bg-emerald-100 text-emerald-800 border-emerald-200";
		case "RELATED":
			return "bg-amber-100 text-amber-800 border-amber-200";
		case "MISSING":
			return "bg-red-100 text-red-700 border-red-200";
	}
}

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
	const urlMin = searchParams.get("salaryMin") ?? "";
	const urlMax = searchParams.get("salaryMax") ?? "";
	const [minInput, setMinInput] = useState(urlMin);
	const [maxInput, setMaxInput] = useState(urlMax);
	const [syncedSalaryUrl, setSyncedSalaryUrl] = useState({ min: urlMin, max: urlMax });
	if (syncedSalaryUrl.min !== urlMin || syncedSalaryUrl.max !== urlMax) {
		setSyncedSalaryUrl({ min: urlMin, max: urlMax });
		setMinInput(urlMin);
		setMaxInput(urlMax);
	}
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
	const recommendationValues: RecommendationFilter[] = [
		"STRONG_MATCH",
		"MATCH",
		"PARTIAL_MATCH",
		"NO_MATCH",
		"NOT_ANALYZED",
	];
	const recFilter = recommendationValues.includes(recommendationParam as RecommendationFilter)
		? recommendationParam as RecommendationFilter
		: "ALL";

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
	const [feedback, setFeedback] = useState<{
		type: "success" | "error";
		text: string;
	} | null>(null);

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

	useEffect(() => {
		drawerIdRef.current = drawerDetail?.id ?? null;
	}, [drawerDetail]);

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

	const openDrawer = useCallback(
		async (applicationId: number) => {
			setDrawerLoading(true);
			try {
				const detail = await fetchApplicationById(applicationId);
				setDrawerDetail(detail);
				setDrawerTargetStatusId(detail.statusId);
				setDrawerComment("");
				const idsToFetch = [
					detail.userId,
					...detail.history
						.map((h) => h.changedBy)
						.filter((id): id is string => Boolean(id)),
				];
				ensureProfiles(idsToFetch);
			} catch (err) {
				setFeedback({
					type: "error",
					text:
						err instanceof ApiError
							? err.message
							: "Could not load application details.",
				});
			} finally {
				setDrawerLoading(false);
			}
		},
		[ensureProfiles]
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
			void Promise.resolve().then(() => openDrawer(id));
		}
	}, [authLoading, isStaff, searchParams, router, openDrawer]);

	useEffect(() => {
		if (!isStaff) return;

		const offCreated = onSocketEvent("application:created", (payload) => {
			if (selectedJobId !== null && payload.jobId !== selectedJobId) return;
			void loadBoard(() => true, false);
		});

		const offMoved = onSocketEvent("application:moved", (payload) => {
			void loadBoard(() => true, false);
			if (drawerIdRef.current === payload.applicationId) {
				void openDrawer(payload.applicationId);
			}
		});

		const offWithdrawn = onSocketEvent("application:withdrawn", (payload) => {
			void loadBoard(() => true, false);
			if (drawerIdRef.current === payload.applicationId) {
				void openDrawer(payload.applicationId);
			}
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
			offAiStarted();
			offAiReady();
			offAiFailed();
		};
	}, [isStaff, onSocketEvent, selectedJobId, loadBoard, openDrawer]);

	useEffect(() => {
		if (!drawerDetail) return;
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") setDrawerDetail(null);
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [drawerDetail]);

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
				type: "error",
				text: "Withdrawn applications cannot be moved, and staff cannot move cards into Withdrawn.",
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
			if (drawerDetail?.id === app.id) {
				void openDrawer(app.id);
			}
			void loadBoard(() => true, false);
			setFeedback({
				type: "success",
				text: `Moved application #${app.id} to ${targetStatus.name}.`,
			});
		} catch (err) {
			if (err instanceof ApiError && err.code === "VERSION_CONFLICT") {
				await loadBoard(() => true, false);
				if (drawerDetail?.id === app.id) {
					void openDrawer(app.id);
				}
				setFeedback({
					type: "error",
					text: "This application was updated by another recruiter. The board has been refreshed.",
				});
			} else {
				setFeedback({
					type: "error",
					text:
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
				type: "success",
				text: force
					? "AI re-analysis queued. Results will appear automatically."
					: "AI resume analysis queued. Results will appear automatically.",
			});
		} catch (err) {
			if (
				err instanceof ApiError &&
				(err.code === "ALREADY_ANALYZED" || err.code === "ANALYSIS_IN_PROGRESS")
			) {
				void openDrawer(appId);
				void loadBoard(() => true, false);
			}
			setFeedback({
				type: "error",
				text:
					err instanceof ApiError
						? err.message
						: "Could not start AI analysis.",
			});
		} finally {
			setAnalyzingId(null);
		}
	}

	function setBoardParam(key: string, value: string) {
		const params = new URLSearchParams(queryString);
		if (value) params.set(key, value);
		else params.delete(key);
		if (key === "page") {
			if (value && Number(value) > 1) params.set("page", value);
			else params.delete("page");
		} else {
			params.delete("page");
		}
		const qs = params.toString();
		router.replace(qs ? `${pathname}?${qs}` : pathname);
	}

	function commitSalary(key: "salaryMin" | "salaryMax", raw: string) {
		const clean = sanitizeSalaryInput(raw);
		if (key === "salaryMin") setMinInput(clean);
		else setMaxInput(clean);
		setBoardParam(key, clean);
	}

	function handleResetFilters() {
		setMinInput("");
		setMaxInput("");
		router.replace(pathname);
	}

	function handleSelectJobFilter(nextJobId: string) {
		setBoardParam("jobId", nextJobId);
	}

	async function handleDrawerMoveSubmit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		if (!drawerDetail || drawerTargetStatusId === "") return;
		await performMove(drawerDetail, Number(drawerTargetStatusId), drawerComment);
	}

	if (!authLoading && !isStaff) {
		return (
			<div className="bg-white rounded-[24px] p-10 border border-[#EDEDED] max-w-xl">
				<h1 className="text-2xl font-bold text-[#1A1A1A]">Access restricted</h1>
				<p className="text-sm text-[#1A1A1A]/70 mt-2">
					The Kanban pipeline is available to HR recruiters and administrators only.
				</p>
				<Link
					href="/dashboard"
					className="inline-block mt-5 px-5 py-2.5 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black"
				>
					Back to dashboard
				</Link>
			</div>
		);
	}

	const sortedStatuses = [...statuses].sort((a, b) => a.position - b.position);
	const movableColumns = sortedStatuses.filter((status) => status.name !== "Withdrawn");
	const boardColumns = movableColumns;
	const statusNameById = new Map(sortedStatuses.map((status) => [status.id, status.name]));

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

	return (
		<div className="h-full flex flex-col min-h-0">
			<PageHeader
				title={selectedJob ? `Pipeline · ${selectedJob.title}` : "Kanban pipeline"}
				subtitle={
					loading
						? "Loading..."
						: `${total} matching application${total === 1 ? "" : "s"} · ${connected ? "Live updates active" : "Reconnecting..."}`
				}
				action={
					<>
						<select
							aria-label="Filter by job posting"
							value={selectedJobId !== null ? String(selectedJobId) : ""}
							onChange={(e) => handleSelectJobFilter(e.target.value)}
							className="h-10 max-w-xs rounded-[12px] bg-white border border-[#E5E5E5] px-3 text-xs font-semibold text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
						>
							<option value="">All job postings</option>
							{jobs.map((job) => (
								<option key={job.id} value={job.id}>
									{job.title}
								</option>
							))}
						</select>

						<select
							aria-label="Filter by AI recommendation"
							value={recFilter}
							onChange={(e) =>
								setBoardParam("recommendation", e.target.value === "ALL" ? "" : e.target.value)
							}
							className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-3 text-xs font-semibold text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
						>
							<option value="ALL">All AI ratings</option>
							<option value="STRONG_MATCH">Strong match</option>
							<option value="MATCH">Match</option>
							<option value="PARTIAL_MATCH">Partial match</option>
							<option value="NO_MATCH">No match</option>
							<option value="NOT_ANALYZED">Not analyzed</option>
						</select>

						<select
							aria-label="Filter by application status"
							value={searchParams.get("statusId") ?? ""}
							onChange={(e) => setBoardParam("statusId", e.target.value)}
							className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-3 text-xs font-semibold text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
						>
							<option value="">All statuses</option>
							{statuses
								.filter((status) => status.name !== "Withdrawn")
								.map((status) => (
									<option key={status.id} value={status.id}>{status.name}</option>
								))}
						</select>

						<input
							type="search"
							maxLength={250}
							value={searchParams.get("q") ?? ""}
							onChange={(e) => setBoardParam("q", e.target.value)}
							placeholder="Search job title or description..."
							aria-label="Search applications by job"
							className="h-10 w-full sm:w-56 rounded-[12px] bg-white border border-[#E5E5E5] px-3.5 text-xs outline-none focus:border-[#1A1A1A]"
						/>

						<input
							type="search"
							maxLength={250}
							value={searchParams.get("location") ?? ""}
							onChange={(e) => setBoardParam("location", e.target.value)}
							placeholder="Job location"
							aria-label="Filter by job location"
							className="h-10 w-36 rounded-[12px] bg-white border border-[#E5E5E5] px-3 text-xs"
						/>
						<select
							value={searchParams.get("employmentType") ?? ""}
							onChange={(e) => setBoardParam("employmentType", e.target.value)}
							aria-label="Filter by employment type"
							className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-3 text-xs"
						>
							<option value="">All employment types</option>
							{EMPLOYMENT_TYPES.map((type) => (
								<option key={type} value={type}>{formatEmploymentType(type)}</option>
							))}
						</select>
						<select
							value={searchParams.get("workArrangement") ?? ""}
							onChange={(e) => setBoardParam("workArrangement", e.target.value)}
							aria-label="Filter by work arrangement"
							className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-3 text-xs"
						>
							<option value="">All arrangements</option>
							{Object.entries(workArrangementLabels).map(([value, label]) => (
								<option key={value} value={value}>{label}</option>
							))}
						</select>
						<input
							type="number"
							min={0}
							step={1}
							value={minInput}
							onChange={(e) => setMinInput(e.target.value)}
							onBlur={(e) => commitSalary("salaryMin", e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter") commitSalary("salaryMin", e.currentTarget.value);
							}}
							placeholder="Min salary"
							aria-label="Minimum job salary"
							className="h-10 w-28 rounded-[12px] bg-white border border-[#E5E5E5] px-2 text-xs"
						/>
						<input
							type="number"
							min={0}
							step={1}
							value={maxInput}
							onChange={(e) => setMaxInput(e.target.value)}
							onBlur={(e) => commitSalary("salaryMax", e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter") commitSalary("salaryMax", e.currentTarget.value);
							}}
							placeholder="Max salary"
							aria-label="Maximum job salary"
							className="h-10 w-28 rounded-[12px] bg-white border border-[#E5E5E5] px-2 text-xs"
						/>

						<input
							type="search"
							value={searchParams.get("candidate") ?? ""}
							onChange={(e) => setBoardParam("candidate", e.target.value)}
							placeholder="Filter applicants on this page..."
							aria-label="Filter applicants on the current page"
							className="h-10 w-full sm:w-56 rounded-[12px] bg-white border border-[#E5E5E5] px-3.5 text-xs outline-none focus:border-[#1A1A1A]"
						/>

						<input
							type="date"
							value={searchParams.get("dateFrom") ?? ""}
							onChange={(e) => setBoardParam("dateFrom", e.target.value)}
							aria-label="Applications from date"
							className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-2 text-xs"
						/>
						<input
							type="date"
							value={searchParams.get("dateTo") ?? ""}
							onChange={(e) => setBoardParam("dateTo", e.target.value)}
							aria-label="Applications through date"
							className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-2 text-xs"
						/>

						<select
							value={searchParams.get("sortBy") ?? "appliedAt"}
							onChange={(e) => setBoardParam("sortBy", e.target.value)}
							aria-label="Sort applications by"
							className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-3 text-xs"
						>
							<option value="appliedAt">Application date</option>
							<option value="updatedAt">Last updated</option>
						</select>
						<select
							value={searchParams.get("order") ?? "desc"}
							onChange={(e) => setBoardParam("order", e.target.value)}
							aria-label="Sort direction"
							className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-3 text-xs"
						>
							<option value="desc">Descending</option>
							<option value="asc">Ascending</option>
						</select>

						<button
							type="button"
							onClick={handleResetFilters}
							className="h-10 px-4 rounded-[12px] bg-[#EDEDED] hover:bg-[#DFDFDF] text-xs font-semibold text-[#1A1A1A] cursor-pointer"
						>
							Reset
						</button>
						<button
							type="button"
							disabled={loading}
							onClick={() => void loadBoard()}
							className="h-10 px-4 rounded-[12px] bg-[#EDEDED] hover:bg-[#DFDFDF] text-xs font-semibold text-[#1A1A1A] disabled:opacity-50 cursor-pointer"
						>
							Refresh
						</button>
					</>
				}
			/>

			{feedback && (
				<div
					className={`mb-4 px-4 py-3 rounded-[14px] text-sm font-medium border flex items-center justify-between gap-3 ${
						feedback.type === "success"
							? "bg-emerald-50 text-emerald-800 border-emerald-200"
							: "bg-red-50 text-red-700 border-red-200"
					}`}
				>
					<span>{feedback.text}</span>
					<button
						type="button"
						onClick={() => setFeedback(null)}
						className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
					>
						✕
					</button>
				</div>
			)}

			{error && (
				<div className="mb-4 px-4 py-3 rounded-[14px] bg-red-50 text-red-700 border border-red-200 text-sm">
					{error}
				</div>
			)}

			<div className="flex-1 min-h-0 overflow-x-auto pb-2">
				{loading ? (
					<p className="text-[#1A1A1A]/70">Loading Kanban board...</p>
				) : boardColumns.length === 0 ? (
					<p className="text-[#1A1A1A]/70">No pipeline stages configured.</p>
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
											? "bg-[#EDEDED] border-[#1A1A1A]"
											: "bg-white border-[#D9D9D9]"
									}`}
								>
									<div className="flex items-center justify-between gap-2 px-1 mb-4">
										<div className="flex items-center gap-2 min-w-0">
											<Tag className={statusBadgeStyle(column.name)}>
												{column.name}
											</Tag>
										</div>
										<span className="text-xs font-bold text-[#1A1A1A]/60">
											{columnApps.length}
										</span>
									</div>

									<div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-0.5">
										{columnApps.length === 0 ? (
											<div className="rounded-[14px] bg-[#EDEDED] p-5 text-center text-xs text-[#1A1A1A]/45">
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
												const recBadge = recommendationBadge(
													ai?.recommendation ?? null
												);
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
														className={`bg-[#EDEDED] rounded-[14px] p-5 flex flex-col gap-3 transition-opacity ${
															draggingId === app.id ? "opacity-50" : ""
														} cursor-grab active:cursor-grabbing`}
													>
														<div
															onClick={() => void openDrawer(app.id)}
															className="cursor-pointer"
														>
															<div className="flex items-start justify-between gap-2">
																<p className="text-sm font-bold text-[#1A1A1A] truncate">
																	{candidateLabel}
																</p>
																<span className="text-[11px] text-[#1A1A1A]/45 shrink-0">
																	#{app.id}
																</span>
															</div>
															<Tag className={statusBadgeStyle(app.status.name)}>
																{app.status.name}
															</Tag>
															{candidate?.email && (
																<p className="text-xs text-[#1A1A1A]/60 truncate">
																	{candidate.email}
																</p>
															)}
															{selectedJobId === null && (
																<p className="text-xs font-medium text-[#1A1A1A]/75 mt-1 truncate">
																	{app.job.title}
																</p>
															)}
														</div>

														{/* AI Evaluation Pill */}
														<div
															onClick={() => void openDrawer(app.id)}
															className="rounded-[10px] bg-white px-3 py-2 cursor-pointer"
														>
															{!ai ? (
																<p className="text-xs text-[#1A1A1A]/55 font-medium">
																	{app.resume ? "AI review not requested" : "No resume attached"}
																</p>
															) : ai.analysisStatus === "PENDING" ||
															  ai.analysisStatus === "PROCESSING" ? (
																<div className="flex items-center gap-2 text-xs text-indigo-700 font-medium">
																	<span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
																	AI analyzing resume...
																</div>
															) : ai.analysisStatus === "FAILED" ? (
																<p className="text-xs text-red-600 font-medium">
																	AI evaluation failed
																</p>
															) : (
																<div className="flex flex-wrap items-center justify-between gap-1.5">
																	<span className="text-xs font-bold text-[#1A1A1A]">
																		AI Score: {score !== null ? `${score}%` : "—"}
																	</span>
																	{recBadge && (
																		<span
																			className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${recBadge.className}`}
																		>
																			{recBadge.label}
																		</span>
																	)}
																</div>
															)}
														</div>

														<div className="flex items-center justify-between gap-2 pt-1 border-t border-[#F2F2F2]">
															<button
																type="button"
																onClick={() => void openDrawer(app.id)}
																className="text-xs font-semibold text-[#1A1A1A] hover:underline cursor-pointer"
															>
																Details
															</button>

															<select
																aria-label={`Move application #${app.id}`}
																disabled={isBusy}
																value={String(app.statusId)}
																onChange={(e) =>
																	void performMove(app, Number(e.target.value))
																}
																className="text-[11px] rounded-[10px] border-2 border-[#1A1A1A] bg-transparent px-2 py-1 font-medium text-[#1A1A1A] outline-none cursor-pointer disabled:opacity-50"
															>
																{movableColumns.map((status) => (
																	<option key={status.id} value={status.id}>
																		{status.name}
																	</option>
																))}
															</select>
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
				onPageChange={(nextPage) => setBoardParam("page", nextPage <= 1 ? "" : String(nextPage))}
			/>

			{drawerDetail &&
				createPortal(
					<div
						onClick={() => setDrawerDetail(null)}
						className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
					>
						<div
							role="dialog"
							aria-modal="true"
							onClick={(e) => e.stopPropagation()}
							className="relative w-full max-w-xl h-full bg-white shadow-2xl overflow-y-auto p-5 sm:p-7 flex flex-col gap-6"
						>
							<div className="flex items-start justify-between gap-4">
								<div className="min-w-0">
									<div className="flex flex-wrap items-center gap-2">
										<h2 className="text-xl font-bold text-[#1A1A1A]">
											{profiles[drawerDetail.userId]
												? userDisplayName(profiles[drawerDetail.userId])
												: `Applicant ${drawerDetail.userId.slice(0, 8)}`}
										</h2>
										<span
											className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusBadgeStyle(
												drawerDetail.status.name
											)}`}
										>
											{drawerDetail.status.name}
										</span>
									</div>
									<p className="text-xs text-[#1A1A1A]/65 mt-1">
										{drawerDetail.job.title} · Application #{drawerDetail.id} · Applied{" "}
										{new Date(drawerDetail.appliedAt).toLocaleString()}
									</p>
								</div>

								<button
									type="button"
									onClick={() => setDrawerDetail(null)}
									aria-label="Close drawer"
									className="w-9 h-9 rounded-full bg-[#EDEDED] hover:bg-[#D9D9D9] shrink-0 cursor-pointer"
								>
									✕
								</button>
							</div>

							{drawerLoading && (
								<p className="text-xs text-[#1A1A1A]/60">Refreshing details...</p>
							)}

							{/* Candidate Info */}
							<section className="p-4 rounded-[18px] bg-[#F6F6F6] space-y-1.5">
								<h3 className="text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/60">
									Candidate Profile
								</h3>
								{profiles[drawerDetail.userId] ? (
									<>
										<p className="text-sm font-semibold text-[#1A1A1A]">
											{profiles[drawerDetail.userId].email}
										</p>
										<p className="text-xs text-[#1A1A1A]/70">
											{[
												profiles[drawerDetail.userId].phone,
												profiles[drawerDetail.userId].location,
											]
												.filter(Boolean)
												.join(" · ") || "No phone or location listed"}
										</p>
										{profiles[drawerDetail.userId].bio && (
											<p className="text-xs text-[#1A1A1A]/80 pt-1">
												{profiles[drawerDetail.userId].bio}
											</p>
										)}
										{(() => {
											const linkedin = safeExternalUrl(profiles[drawerDetail.userId].linkedinUrl);
											const github = safeExternalUrl(profiles[drawerDetail.userId].githubUrl);
											const portfolio = safeExternalUrl(profiles[drawerDetail.userId].portfolioUrl);
											if (!linkedin && !github && !portfolio) return null;
											return (
												<div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold">
													{linkedin && (
														<a
															href={linkedin}
															target="_blank"
															rel="noopener noreferrer"
															className="text-blue-700 hover:underline"
														>
															LinkedIn ↗
														</a>
													)}
													{github && (
														<a
															href={github}
															target="_blank"
															rel="noopener noreferrer"
															className="text-[#1A1A1A] hover:underline"
														>
															GitHub ↗
														</a>
													)}
													{portfolio && (
														<a
															href={portfolio}
															target="_blank"
															rel="noopener noreferrer"
															className="text-emerald-700 hover:underline"
														>
															Portfolio ↗
														</a>
													)}
												</div>
											);
										})()}
									</>
								) : (
									<p className="text-xs text-[#1A1A1A]/65">
										User ID: {drawerDetail.userId}
									</p>
								)}
							</section>

							{/* AI Evaluation */}
							<section className="p-5 rounded-[18px] bg-[#F6F6F6] border border-[#EAEAEA] space-y-3">
								{(() => {
									const ai = drawerDetail.aiAnalyses?.[0];
									const hasResume = Boolean(drawerDetail.resume);
									const isRunning =
										ai?.analysisStatus === "PENDING" ||
										ai?.analysisStatus === "PROCESSING";
									const isBusy = analyzingId === drawerDetail.id;

									return (
										<>
											<div className="flex items-center justify-between gap-2">
												<h3 className="text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/60">
													AI Resume Evaluation
												</h3>
												{hasResume && !isRunning && !ai && (
													<button
														type="button"
														disabled={isBusy}
														onClick={() => void handleRunAiAnalysis(drawerDetail.id, false)}
														className="px-3 py-1.5 rounded-[10px] bg-[#1A1A1A] hover:bg-black text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
													>
														{isBusy ? "Starting..." : "Run AI analysis"}
													</button>
												)}
												{hasResume && !isRunning && ai?.analysisStatus === "FAILED" && (
													<button
														type="button"
														disabled={isBusy}
														onClick={() => void handleRunAiAnalysis(drawerDetail.id, true)}
														className="px-3 py-1.5 rounded-[10px] bg-[#1A1A1A] hover:bg-black text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
													>
														{isBusy ? "Starting..." : "Retry AI analysis"}
													</button>
												)}
												{hasResume && !isRunning && ai?.analysisStatus === "COMPLETED" && (
													<button
														type="button"
														disabled={isBusy}
														onClick={() => void handleRunAiAnalysis(drawerDetail.id, true)}
														className="px-3 py-1 rounded-[10px] bg-white border border-[#DEDEDE] hover:bg-[#EDEDED] text-xs font-semibold text-[#1A1A1A] disabled:opacity-50 cursor-pointer"
													>
														{isBusy ? "Starting..." : "Re-analyze"}
													</button>
												)}
											</div>

											{!ai ? (
												<p className="text-sm text-[#1A1A1A]/65">
													{hasResume
														? "No AI review has been requested yet. Click \"Run AI analysis\" to evaluate this resume against the job requirements."
														: "No resume is attached to this application (removed by candidate)."}
												</p>
											) : isRunning ? (
												<div className="flex items-center gap-2 text-sm text-indigo-700 font-medium">
													<span className="w-2.5 h-2.5 rounded-full bg-indigo-500 animate-pulse" />
													Evaluation is currently {ai.analysisStatus.toLowerCase()}...
												</div>
											) : ai.analysisStatus === "FAILED" ? (
												<p className="text-sm text-red-600 font-medium">
													AI evaluation failed for this resume.
												</p>
											) : (
												(() => {
													const score = numericScore(ai.matchScore);
													const rec = recommendationBadge(ai.recommendation);
													return (
														<>
															<div className="flex flex-wrap items-center justify-between gap-2">
																<div>
																	<span className="text-2xl font-bold text-[#1A1A1A]">
																		{score !== null ? `${score}%` : "N/A"}
																	</span>
																	<span className="text-xs text-[#1A1A1A]/60 ml-2">
																		match score
																	</span>
																</div>
																{rec && (
																	<span
																		className={`px-3 py-1 rounded-full text-xs font-semibold border ${rec.className}`}
																	>
																		{rec.label}
																	</span>
																)}
															</div>

															{score !== null && (
																<div className="w-full h-2 rounded-full bg-[#E2E2E2] overflow-hidden">
																	<div
																		className="h-full bg-[#1A1A1A] rounded-full transition-all"
																		style={{
																			width: `${Math.min(100, Math.max(0, score))}%`,
																		}}
																	/>
																</div>
															)}

															{ai.summary && (
																<p className="text-sm text-[#1A1A1A]/85 leading-relaxed">
																	{ai.summary}
																</p>
															)}

															{ai.skillMatches && ai.skillMatches.length > 0 && (
																<div className="pt-1">
																	<p className="text-[11px] font-semibold uppercase tracking-wide text-[#1A1A1A]/55 mb-2">
																		Skill Matches
																	</p>
																	<div className="flex flex-wrap gap-1.5">
																		{ai.skillMatches.map((m, idx) => (
																			<span
																				key={`${m.skillId}-${idx}`}
																				className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${skillMatchClass(
																					m.matchType
																				)}`}
																			>
																				{m.skill?.name ??
																					m.skillName ??
																					`Skill #${m.skillId}`}{" "}
																				· {m.matchType.toLowerCase()}
																			</span>
																		))}
																	</div>
																</div>
															)}
														</>
													);
												})()
											)}
										</>
									);
								})()}
							</section>

							{/* Resume & Cover Letter */}
							<section className="space-y-3">
								{drawerDetail.resume && (
									<div className="p-4 rounded-[16px] bg-[#F6F6F6] flex flex-wrap items-center justify-between gap-3">
										<div className="min-w-0">
											<p className="text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/60">
												Resume
											</p>
											<p className="text-sm font-medium text-[#1A1A1A] mt-1 break-all">
												{drawerDetail.resume.originalFilename}
											</p>
											<p className="text-xs text-[#1A1A1A]/55">
												Uploaded{" "}
												{new Date(drawerDetail.resume.uploadedAt).toLocaleString()}
											</p>
										</div>
										<div className="flex items-center gap-2 shrink-0">
											<button
												type="button"
												onClick={() => {
													if (!drawerDetail.resume) return;
													void openOrDownloadResume(
														drawerDetail.resume.id,
														drawerDetail.resume.originalFilename,
														false
													).catch((err) =>
														setFeedback({
															type: "error",
															text:
																err instanceof ApiError
																	? err.message
																	: "Could not open resume PDF.",
														})
													);
												}}
												className="px-3 py-1.5 rounded-[10px] bg-white border border-[#DEDEDE] hover:bg-[#EDEDED] text-xs font-semibold text-[#1A1A1A] cursor-pointer"
											>
												View PDF
											</button>
											<button
												type="button"
												onClick={() => {
													if (!drawerDetail.resume) return;
													void openOrDownloadResume(
														drawerDetail.resume.id,
														drawerDetail.resume.originalFilename,
														true
													).catch((err) =>
														setFeedback({
															type: "error",
															text:
																err instanceof ApiError
																	? err.message
																	: "Could not download resume PDF.",
														})
													);
												}}
												className="px-3 py-1.5 rounded-[10px] bg-[#1A1A1A] hover:bg-black text-white text-xs font-semibold cursor-pointer"
											>
												Download
											</button>
										</div>
									</div>
								)}

								{drawerDetail.coverLetter && (
									<div>
										<h3 className="text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/60 mb-1.5">
											Cover Letter
										</h3>
										<p className="text-sm text-[#1A1A1A]/85 whitespace-pre-line p-4 rounded-[16px] bg-[#F6F6F6]">
											{drawerDetail.coverLetter}
										</p>
									</div>
								)}
							</section>

							{/* Move Stage with Comment */}
							{drawerDetail.status.name !== "Withdrawn" && (
								<form
									onSubmit={handleDrawerMoveSubmit}
									className="p-4 rounded-[18px] bg-[#F6F6F6] space-y-3"
								>
									<h3 className="text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/60">
										Move Stage & Add Note
									</h3>
									<div className="flex flex-wrap gap-2">
										<select
											value={
												drawerTargetStatusId === ""
													? ""
													: String(drawerTargetStatusId)
											}
											onChange={(e) =>
												setDrawerTargetStatusId(Number(e.target.value))
											}
											className="flex-1 h-10 rounded-[10px] bg-white border border-[#DEDEDE] px-3 text-sm outline-none"
										>
											{movableColumns.map((col) => (
												<option key={col.id} value={col.id}>
													{col.name}
												</option>
											))}
										</select>
										<button
											type="submit"
											disabled={
												movingId === drawerDetail.id ||
												drawerTargetStatusId === "" ||
												drawerTargetStatusId === drawerDetail.statusId
											}
											className="px-4 h-10 rounded-[10px] bg-[#1A1A1A] hover:bg-black text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
										>
											{movingId === drawerDetail.id ? "Moving..." : "Move stage"}
										</button>
									</div>
									<textarea
										rows={2}
										maxLength={10000}
										value={drawerComment}
										onChange={(e) => setDrawerComment(e.target.value)}
										placeholder="Optional internal recruiter comment (visible to staff only)..."
										className="w-full rounded-[10px] bg-white border border-[#DEDEDE] p-2.5 text-xs outline-none focus:border-[#1A1A1A]"
									/>
								</form>
							)}

							{/* History Timeline */}
							<section>
								<h3 className="text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/60 mb-3">
									Status History
								</h3>
								{drawerDetail.history.length === 0 ? (
									<p className="text-xs text-[#1A1A1A]/60">No history recorded yet.</p>
								) : (
									<ol className="space-y-3 border-l-2 border-[#EDEDED] pl-4">
										{drawerDetail.history.map((entry) => {
											const fromName =
												entry.fromStatusId !== null
													? statusNameById.get(entry.fromStatusId) ??
														`Stage #${entry.fromStatusId}`
													: null;
											const toName =
												statusNameById.get(entry.toStatusId) ??
												`Stage #${entry.toStatusId}`;
											const actor = entry.changedBy
												? profiles[entry.changedBy]
													? userDisplayName(profiles[entry.changedBy])
													: entry.changedBy.slice(0, 8)
												: null;

											return (
												<li key={entry.id} className="relative">
													<span className="absolute -left-[21px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#1A1A1A]" />
													<p className="text-sm font-semibold text-[#1A1A1A]">
														{fromName ? `${fromName} → ${toName}` : `Applied (${toName})`}
													</p>
													<p className="text-xs text-[#1A1A1A]/55">
														{new Date(entry.changedAt).toLocaleString()}
														{actor ? ` · by ${actor}` : ""}
													</p>
													{entry.comment && (
														<p className="text-xs text-[#1A1A1A]/80 mt-1 p-2.5 rounded-[10px] bg-[#F6F6F6]">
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
					</div>,
					document.body
				)}
		</div>
	);
}

export default function ApplicationsPipelinePage() {
	return (
		<Suspense fallback={<p className="text-[#1A1A1A]/70">Loading pipeline...</p>}>
			<KanbanPipelineContent />
		</Suspense>
	);
}
