"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { useSocket, type JobStatus } from "@/hooks/useSocket";
import { ApiError } from "@/utils/api";
import Pagination from "@/components/ui/Pagination";
import AiJobAssistant, {
	type JobDraftFieldsPayload,
	type JobDraftSuggestedSkill,
} from "@/components/dashboard/hr/AiJobAssistant";
import { buildCleanSearchParams, sanitizeSalaryInput } from "@/utils/pagination";
import {
	addJobSkill,
	createJob,
	createSkill,
	deleteJob,
	EMPLOYMENT_TYPES,
	formatEmploymentType,
	formatSalary,
	getJobsPage,
	getJobSkills,
	getSkills,
	JOB_STATUSES,
	jobStatusBadgeStyle,
	removeJobSkill,
	updateJob,
	workArrangementLabels,
	type EmploymentType,
	type Job,
	type JobPayload,
	type JobSkill,
	type Skill,
} from "@/utils/jobs";

const MAX_SALARY_INT = 2_147_483_647;
const PAGE_LIMIT = 10;
const JOB_QUERY_KEYS = [
	"page",
	"status",
	"q",
	"location",
	"employmentType",
	"workArrangement",
	"salaryMin",
	"salaryMax",
	"dateFrom",
	"dateTo",
	"sortBy",
	"order",
] as const;

type StatusFilter = "ALL" | JobStatus;

type JobFormState = {
	title: string;
	description: string;
	location: string;
	employmentType: EmploymentType | "";
	workArrangement: NonNullable<Job["workArrangement"]>;
	status: JobStatus;
	salaryMin: string;
	salaryMax: string;
	deadline: string;
};

const EMPTY_FORM: JobFormState = {
	title: "",
	description: "",
	location: "",
	employmentType: "FULL_TIME",
	workArrangement: "ON_SITE",
	status: "DRAFT",
	salaryMin: "",
	salaryMax: "",
	deadline: "",
};

function isoToDatetimeLocal(iso: string | null): string {
	if (!iso) return "";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "";
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
		date.getHours()
	)}:${pad(date.getMinutes())}`;
}

function datetimeLocalToIso(local: string): string | null {
	const trimmed = local.trim();
	if (!trimmed) return null;
	const date = new Date(trimmed);
	if (Number.isNaN(date.getTime())) return null;
	return date.toISOString();
}

function formFromJob(job: Job): JobFormState {
	return {
		title: job.title,
		description: job.description ?? "",
		location: job.location ?? "",
		employmentType: (job.employmentType as EmploymentType) ?? "",
		workArrangement: job.workArrangement ?? "ON_SITE",
		status: job.status ?? "DRAFT",
		salaryMin: job.salaryMin !== null ? String(job.salaryMin) : "",
		salaryMax: job.salaryMax !== null ? String(job.salaryMax) : "",
		deadline: isoToDatetimeLocal(job.deadline),
	};
}

export default function ManageJobsPage() {
	const { loading: authLoading, isStaff } = useAuth();
	const { onSocketEvent } = useSocket();
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const queryString = searchParams.toString();
	const page = Math.max(1, Number(searchParams.get("page")) || 1);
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
	const rawStatus = searchParams.get("status");
	const statusFilter: StatusFilter = rawStatus && JOB_STATUSES.includes(rawStatus as JobStatus)
		? rawStatus as JobStatus
		: "ALL";
	const [jobs, setJobs] = useState<Job[]>([]);
	const [total, setTotal] = useState(0);
	const [totalPages, setTotalPages] = useState(1);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const requestId = useRef(0);

	const [modalOpen, setModalOpen] = useState(false);
	const [editingJob, setEditingJob] = useState<Job | null>(null);
	const [form, setForm] = useState<JobFormState>(EMPTY_FORM);
	const [formError, setFormError] = useState("");
	const [saving, setSaving] = useState(false);
	const [aiPromptOpen, setAiPromptOpen] = useState(false);
	const [aiBusy, setAiBusy] = useState(false);
	const descriptionRef = useRef<HTMLTextAreaElement | null>(null);

	const [skillCatalog, setSkillCatalog] = useState<Skill[]>([]);
	const [jobSkills, setJobSkills] = useState<JobSkill[]>([]);
	const [skillsLoading, setSkillsLoading] = useState(false);
	const [selectedSkillId, setSelectedSkillId] = useState("");
	const [selectedSkillRequired, setSelectedSkillRequired] = useState(true);
	const [newSkillName, setNewSkillName] = useState("");
	const [skillActionBusy, setSkillActionBusy] = useState(false);
	const [skillError, setSkillError] = useState("");

	const [busyJobId, setBusyJobId] = useState<number | null>(null);
	const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
	const [archivePromptJobId, setArchivePromptJobId] = useState<number | null>(null);
	const [feedback, setFeedback] = useState<{
		type: "success" | "error";
		text: string;
	} | null>(null);

	const refreshJobs = useCallback(async (isCurrent: () => boolean = () => true, showLoading = true) => {
		const source = new URLSearchParams(queryString);
		const { params, validationError } = buildCleanSearchParams(source, JOB_QUERY_KEYS);
		if (validationError) {
			setError(validationError);
			setLoading(false);
			return;
		}
		const currentRequest = ++requestId.current;
		if (showLoading) setLoading(true);
		try {
			params.set("limit", String(PAGE_LIMIT));
			const result = await getJobsPage(params, { auth: true });
			if (!isCurrent() || currentRequest !== requestId.current) return;
			const lastPage = Math.max(1, result.totalPages);
			setJobs(result.items);
			setTotal(result.total);
			setTotalPages(lastPage);
			setError("");
			if (page > lastPage) {
				const corrected = new URLSearchParams(queryString);
				if (lastPage <= 1) corrected.delete("page");
				else corrected.set("page", String(lastPage));
				const qs = corrected.toString();
				router.replace(qs ? `${pathname}?${qs}` : pathname);
			}
		} catch (err) {
			if (isCurrent() && currentRequest === requestId.current) {
				setError(err instanceof ApiError ? err.message : "Could not load job postings.");
			}
		} finally {
			if (isCurrent() && currentRequest === requestId.current) setLoading(false);
		}
	}, [page, pathname, queryString, router]);

	useEffect(() => {
		if (authLoading || !isStaff) return;
		let active = true;
		const timer = window.setTimeout(
			() => void refreshJobs(() => active, true),
			hasTextSearch ? 250 : 0,
		);
		return () => {
			active = false;
			window.clearTimeout(timer);
		};
	}, [authLoading, hasTextSearch, isStaff, queryString, refreshJobs]);

	useEffect(() => {
		if (!isStaff) return;
		const offCreated = onSocketEvent("job:created", () => void refreshJobs(() => true, false));
		const offUpdated = onSocketEvent("job:updated", () => void refreshJobs(() => true, false));
		const offDeleted = onSocketEvent("job:deleted", () => void refreshJobs(() => true, false));

		return () => {
			offCreated();
			offUpdated();
			offDeleted();
		};
	}, [isStaff, onSocketEvent, refreshJobs]);

	function setListParam(key: string, value: string) {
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
		setListParam(key, clean);
	}

	function handleResetFilters() {
		setMinInput("");
		setMaxInput("");
		router.replace(pathname);
	}

	useEffect(() => {
		if (!modalOpen) return;
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape" && !saving && !aiPromptOpen) setModalOpen(false);
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [modalOpen, saving, aiPromptOpen]);

	async function loadSkillCatalog(): Promise<void> {
		try {
			const catalog = await getSkills();
			setSkillCatalog(catalog);
		} catch {
			// Catalog will remain empty; error shown only on user action
		}
	}

	function openCreateModal() {
		setEditingJob(null);
		setForm(EMPTY_FORM);
		setFormError("");
		setAiPromptOpen(false);
		setAiBusy(false);
		setJobSkills([]);
		setSelectedSkillId("");
		setSelectedSkillRequired(true);
		setNewSkillName("");
		setSkillError("");
		setModalOpen(true);
		void loadSkillCatalog();
	}

	function openEditModal(job: Job) {
		setEditingJob(job);
		setForm(formFromJob(job));
		setFormError("");
		setAiPromptOpen(false);
		setAiBusy(false);
		setJobSkills([]);
		setSelectedSkillId("");
		setSelectedSkillRequired(true);
		setNewSkillName("");
		setSkillError("");
		setSkillsLoading(true);
		setModalOpen(true);
		void Promise.all([loadSkillCatalog(), getJobSkills(job.id)])
			.then(([, attached]) => setJobSkills(attached))
			.finally(() => setSkillsLoading(false));
	}

	async function applyAiSuggestedSkills(suggested: JobDraftSuggestedSkill[]): Promise<number> {
		let catalog = skillCatalog;
		if (catalog.length === 0) {
			try {
				catalog = await getSkills();
				setSkillCatalog(catalog);
			} catch {
				return 0;
			}
		}

		const catalogMap = new Map<string, Skill>();
		for (const item of catalog) {
			catalogMap.set(item.name.trim().toLowerCase(), item);
		}

		const attachedIds = new Set<number>(jobSkills.map((item) => item.skillId));
		const attachedNames = new Set<string>(
			jobSkills.map((item) => item.skill.name.trim().toLowerCase()),
		);
		let addedCount = 0;
		let refreshedCatalog = false;

		for (const entry of suggested) {
			const cleanName = entry.name.trim().slice(0, 100);
			if (!cleanName) continue;
			const key = cleanName.toLowerCase();
			if (attachedNames.has(key)) continue;

			let skill = catalogMap.get(key);
			if (!skill) {
				try {
					const created = await createSkill(cleanName);
					skill = created;
					catalogMap.set(created.name.trim().toLowerCase(), created);
					setSkillCatalog((prev) =>
						prev.some((s) => s.id === created.id)
							? prev
							: [...prev, created].sort((a, b) => a.name.localeCompare(b.name)),
					);
				} catch (err) {
					if (err instanceof ApiError && err.code === "SKILL_EXISTS" && !refreshedCatalog) {
						refreshedCatalog = true;
						try {
							const latest = await getSkills();
							setSkillCatalog(latest);
							for (const s of latest) catalogMap.set(s.name.trim().toLowerCase(), s);
							skill = catalogMap.get(key);
						} catch {
							skill = undefined;
						}
					}
				}
			}

			if (!skill || attachedIds.has(skill.id)) continue;

			if (editingJob) {
				try {
					const added = await addJobSkill(editingJob.id, {
						skillId: skill.id,
						isRequired: Boolean(entry.isRequired),
					});
					attachedIds.add(skill.id);
					attachedNames.add(key);
					setJobSkills((prev) =>
						prev.some((item) => item.skillId === added.skillId) ? prev : [...prev, added],
					);
					addedCount += 1;
				} catch {
					// Best-effort: skip skill if attachment fails
				}
			} else {
				const resolvedSkill = skill;
				attachedIds.add(resolvedSkill.id);
				attachedNames.add(key);
				setJobSkills((prev) =>
					prev.some((item) => item.skillId === resolvedSkill.id)
						? prev
						: [
								...prev,
								{
									jobId: 0,
									skillId: resolvedSkill.id,
									isRequired: Boolean(entry.isRequired),
									importance: null,
									skill: resolvedSkill,
								},
							],
				);
				addedCount += 1;
			}
		}

		return addedCount;
	}

	async function handleApplyAiFields(fields: JobDraftFieldsPayload): Promise<string[]> {
		const applied: string[] = [];
		const patch: Partial<JobFormState> = {};

		if (typeof fields.title === "string" && fields.title.trim()) {
			patch.title = fields.title.trim().slice(0, 250);
			applied.push("Title");
		}
		if (typeof fields.location === "string" && fields.location.trim()) {
			patch.location = fields.location.trim().slice(0, 250);
			applied.push("Location");
		}
		if (fields.employmentType && EMPLOYMENT_TYPES.includes(fields.employmentType)) {
			patch.employmentType = fields.employmentType;
			applied.push("Employment type");
		}
		if (
			fields.workArrangement === "ON_SITE" ||
			fields.workArrangement === "HYBRID" ||
			fields.workArrangement === "REMOTE"
		) {
			patch.workArrangement = fields.workArrangement;
			applied.push("Work arrangement");
		}

		const validSalaryMin =
			typeof fields.salaryMin === "number" &&
			Number.isInteger(fields.salaryMin) &&
			fields.salaryMin >= 0 &&
			fields.salaryMin <= MAX_SALARY_INT
				? fields.salaryMin
				: null;
		const validSalaryMax =
			typeof fields.salaryMax === "number" &&
			Number.isInteger(fields.salaryMax) &&
			fields.salaryMax >= 0 &&
			fields.salaryMax <= MAX_SALARY_INT
				? fields.salaryMax
				: null;

		if (validSalaryMin !== null || validSalaryMax !== null) {
			if (validSalaryMin === null || validSalaryMax === null || validSalaryMin <= validSalaryMax) {
				if (validSalaryMin !== null) patch.salaryMin = String(validSalaryMin);
				if (validSalaryMax !== null) patch.salaryMax = String(validSalaryMax);
				applied.push("Salary");
			}
		}

		if (typeof fields.deadline === "string" && fields.deadline.trim()) {
			const rawDeadline = fields.deadline.trim();
			const formatted = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rawDeadline)
				? rawDeadline
				: isoToDatetimeLocal(rawDeadline);
			if (formatted) {
				patch.deadline = formatted;
				applied.push("Deadline");
			}
		}

		if (Object.keys(patch).length > 0) {
			setForm((prev) => ({ ...prev, ...patch }));
		}

		if (Array.isArray(fields.skills) && fields.skills.length > 0) {
			const addedSkills = await applyAiSuggestedSkills(fields.skills);
			if (addedSkills > 0) {
				applied.push(`${addedSkills} skill${addedSkills === 1 ? "" : "s"}`);
			}
		}

		return applied;
	}

	const handleAiDescriptionChunk = useCallback((token: string, isFirst: boolean) => {
		setForm((prev) => ({
			...prev,
			description: isFirst ? token : prev.description + token,
		}));
		requestAnimationFrame(() => {
			if (descriptionRef.current) {
				descriptionRef.current.scrollTop = descriptionRef.current.scrollHeight;
			}
		});
	}, []);

	async function handleAttachSelectedSkill() {
		const skillId = Number(selectedSkillId);
		if (!Number.isInteger(skillId) || skillId <= 0) return;
		const skill = skillCatalog.find((s) => s.id === skillId);
		if (!skill) return;
		if (jobSkills.some((item) => item.skillId === skillId)) {
			setSkillError("This skill is already attached.");
			return;
		}
		setSkillError("");

		if (!editingJob) {
			setJobSkills((prev) => [
				...prev,
				{ jobId: 0, skillId: skill.id, isRequired: selectedSkillRequired, importance: null, skill },
			]);
			setSelectedSkillId("");
			return;
		}

		setSkillActionBusy(true);
		try {
			const added = await addJobSkill(editingJob.id, {
				skillId: skill.id,
				isRequired: selectedSkillRequired,
			});
			setJobSkills((prev) => [...prev, added]);
			setSelectedSkillId("");
		} catch (err) {
			setSkillError(err instanceof ApiError ? err.message : "Could not attach skill.");
		} finally {
			setSkillActionBusy(false);
		}
	}

	async function handleCreateAndAttachSkill() {
		const name = newSkillName.trim();
		if (!name) return;
		setSkillError("");
		setSkillActionBusy(true);
		try {
			const created = await createSkill(name);
			setSkillCatalog((prev) =>
				[...prev, created].sort((a, b) => a.name.localeCompare(b.name))
			);
			setNewSkillName("");

			if (!editingJob) {
				setJobSkills((prev) => [
					...prev,
					{
						jobId: 0,
						skillId: created.id,
						isRequired: selectedSkillRequired,
						importance: null,
						skill: created,
					},
				]);
			} else {
				const added = await addJobSkill(editingJob.id, {
					skillId: created.id,
					isRequired: selectedSkillRequired,
				});
				setJobSkills((prev) => [...prev, added]);
			}
		} catch (err) {
			setSkillError(err instanceof ApiError ? err.message : "Could not create skill.");
		} finally {
			setSkillActionBusy(false);
		}
	}

	async function handleRemoveSkill(skillId: number) {
		setSkillError("");
		if (!editingJob) {
			setJobSkills((prev) => prev.filter((item) => item.skillId !== skillId));
			return;
		}
		setSkillActionBusy(true);
		try {
			await removeJobSkill(editingJob.id, skillId);
			setJobSkills((prev) => prev.filter((item) => item.skillId !== skillId));
		} catch (err) {
			setSkillError(err instanceof ApiError ? err.message : "Could not remove skill.");
		} finally {
			setSkillActionBusy(false);
		}
	}

	async function handleSubmit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setFormError("");

		const title = form.title.trim();
		if (!title) {
			setFormError("Job title is required.");
			return;
		}

		const parseIntField = (raw: string, label: string): number | null => {
			const trimmed = raw.trim();
			if (!trimmed) return null;
			const num = Number(trimmed);
			if (!Number.isInteger(num) || num < 0 || num > MAX_SALARY_INT) {
				throw new Error(
					`${label} must be a whole number between 0 and ${MAX_SALARY_INT.toLocaleString()}.`
				);
			}
			return num;
		};

		let salaryMin: number | null = null;
		let salaryMax: number | null = null;
		try {
			salaryMin = parseIntField(form.salaryMin, "Minimum salary");
			salaryMax = parseIntField(form.salaryMax, "Maximum salary");
		} catch (err) {
			setFormError(err instanceof Error ? err.message : "Invalid salary.");
			return;
		}

		if (salaryMin !== null && salaryMax !== null && salaryMin > salaryMax) {
			setFormError("Minimum salary cannot exceed maximum salary.");
			return;
		}

		const deadlineIso = datetimeLocalToIso(form.deadline);
		if (form.deadline.trim() && !deadlineIso) {
			setFormError("Please enter a valid deadline date and time.");
			return;
		}

		const payload: JobPayload = {
			title,
			description: form.description.trim() ? form.description.trim() : null,
			location: form.location.trim() ? form.location.trim() : null,
			employmentType: form.employmentType ? form.employmentType : null,
			workArrangement: form.workArrangement,
			status: form.status,
			salaryMin,
			salaryMax,
			deadline: deadlineIso,
		};

		if (
			form.status === "OPEN" &&
			(!editingJob || !editingJob.publishedAt)
		) {
			payload.publishedAt = new Date().toISOString();
		}

		setSaving(true);
		try {
			if (editingJob) {
				const updated = await updateJob(editingJob.id, payload);
				void refreshJobs(() => true, false);
				setFeedback({
					type: "success",
					text: `Updated job "${updated.title}".`,
				});
			} else {
				const created = await createJob(payload);
				if (jobSkills.length > 0) {
					await Promise.allSettled(
						jobSkills.map((item) =>
							addJobSkill(created.id, {
								skillId: item.skillId,
								isRequired: item.isRequired,
							})
						)
					);
				}
				void refreshJobs(() => true, false);
				setFeedback({
					type: "success",
					text: `Created job "${created.title}".`,
				});
			}
			setModalOpen(false);
		} catch (err) {
			setFormError(
				err instanceof ApiError ? err.message : "Could not save job posting."
			);
		} finally {
			setSaving(false);
		}
	}

	async function handleStatusTransition(job: Job, nextStatus: JobStatus) {
		setBusyJobId(job.id);
		setFeedback(null);
		setArchivePromptJobId(null);
		try {
			const payload: JobPayload = { status: nextStatus };
			if (nextStatus === "OPEN" && !job.publishedAt) {
				payload.publishedAt = new Date().toISOString();
			}
			const updated = await updateJob(job.id, payload);
			void refreshJobs(() => true, false);
			setFeedback({
				type: "success",
				text: `"${updated.title}" moved to ${nextStatus}.`,
			});
		} catch (err) {
			setFeedback({
				type: "error",
				text:
					err instanceof ApiError
						? err.message
						: "Could not update job status.",
			});
		} finally {
			setBusyJobId(null);
		}
	}

	async function handleDelete(job: Job) {
		setBusyJobId(job.id);
		setFeedback(null);
		setArchivePromptJobId(null);
		try {
			await deleteJob(job.id);
			void refreshJobs(() => true, false);
			setConfirmDeleteId(null);
			setFeedback({
				type: "success",
				text: `Deleted job "${job.title}".`,
			});
		} catch (err) {
			if (err instanceof ApiError && err.code === "JOB_HAS_APPLICATIONS") {
				setConfirmDeleteId(null);
				setArchivePromptJobId(job.id);
				setFeedback({
					type: "error",
					text: `"${job.title}" already has applications and cannot be deleted. Archive it instead.`,
				});
			} else {
				setFeedback({
					type: "error",
					text:
						err instanceof ApiError
							? err.message
							: "Could not delete job posting.",
				});
			}
		} finally {
			setBusyJobId(null);
		}
	}

	if (!authLoading && !isStaff) {
		return (
			<div className="bg-white rounded-[24px] p-10 border border-[#EDEDED] max-w-xl">
				<h1 className="text-2xl font-bold text-[#1A1A1A]">Access restricted</h1>
				<p className="text-sm text-[#1A1A1A]/70 mt-2">
					Job postings management is available to HR recruiters and administrators only.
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

	const filteredJobs = jobs;

	return (
		<div className="h-full flex flex-col">
			<PageHeader
				title="Job postings"
				subtitle={
					loading
						? "Loading..."
						: `${total} posting${total === 1 ? "" : "s"}`
				}
				action={
					<button
						type="button"
						onClick={openCreateModal}
						className="px-5 py-2.5 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black cursor-pointer"
					>
						+ New job posting
					</button>
				}
			/>

			<div className="flex flex-wrap items-center justify-between gap-3 mb-5">
				<div className="flex flex-wrap gap-1.5 rounded-[14px] bg-white p-1 border border-[#E5E5E5]">
					{(["ALL", ...JOB_STATUSES] as StatusFilter[]).map((status) => (
						<button
							key={status}
							type="button"
							onClick={() => setListParam("status", status === "ALL" ? "" : status)}
							className={`px-3.5 py-1.5 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer ${
								statusFilter === status
									? "bg-[#1A1A1A] text-white"
									: "text-[#1A1A1A]/70 hover:text-[#1A1A1A]"
							}`}
						>
							{status === "ALL" ? "All" : status}
						</button>
					))}
				</div>

				<div className="flex flex-1 flex-wrap justify-end gap-2">
					<input
						type="search"
						maxLength={250}
						value={searchParams.get("q") ?? ""}
						onChange={(event) => setListParam("q", event.target.value)}
						placeholder="Search title or description..."
						aria-label="Search jobs"
						className="h-10 w-full sm:w-56 rounded-[12px] bg-white border border-[#E5E5E5] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
					/>
					<input
						type="search"
						maxLength={250}
						value={searchParams.get("location") ?? ""}
						onChange={(event) => setListParam("location", event.target.value)}
						placeholder="Location"
						aria-label="Filter by location"
						className="h-10 w-36 rounded-[12px] bg-white border border-[#E5E5E5] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
					/>
					<select
						value={searchParams.get("employmentType") ?? ""}
						onChange={(event) => setListParam("employmentType", event.target.value)}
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
						onChange={(event) => setListParam("workArrangement", event.target.value)}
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
						onChange={(event) => setMinInput(event.target.value)}
						onBlur={(event) => commitSalary("salaryMin", event.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter") commitSalary("salaryMin", event.currentTarget.value);
						}}
						placeholder="Min salary"
						aria-label="Minimum salary"
						className="h-10 w-28 rounded-[12px] bg-white border border-[#E5E5E5] px-2 text-xs"
					/>
					<input
						type="number"
						min={0}
						step={1}
						value={maxInput}
						onChange={(event) => setMaxInput(event.target.value)}
						onBlur={(event) => commitSalary("salaryMax", event.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter") commitSalary("salaryMax", event.currentTarget.value);
						}}
						placeholder="Max salary"
						aria-label="Maximum salary"
						className="h-10 w-28 rounded-[12px] bg-white border border-[#E5E5E5] px-2 text-xs"
					/>
					<input
						type="date"
						value={searchParams.get("dateFrom") ?? ""}
						onChange={(event) => setListParam("dateFrom", event.target.value)}
						aria-label="Posted from date"
						className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-2 text-xs"
					/>
					<input
						type="date"
						value={searchParams.get("dateTo") ?? ""}
						onChange={(event) => setListParam("dateTo", event.target.value)}
						aria-label="Posted through date"
						className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-2 text-xs"
					/>
					<select
						value={searchParams.get("sortBy") ?? "createdAt"}
						onChange={(event) => setListParam("sortBy", event.target.value)}
						aria-label="Sort job postings by"
						className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-3 text-xs"
					>
						<option value="createdAt">Newest</option>
						<option value="title">Title</option>
						<option value="salaryMin">Minimum salary</option>
						<option value="deadline">Deadline</option>
					</select>
					<select
						value={searchParams.get("order") ?? "desc"}
						onChange={(event) => setListParam("order", event.target.value)}
						aria-label="Sort direction"
						className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-3 text-xs"
					>
						<option value="desc">Descending</option>
						<option value="asc">Ascending</option>
					</select>
					<button
						type="button"
						onClick={handleResetFilters}
						className="h-10 cursor-pointer rounded-[12px] bg-[#EDEDED] hover:bg-[#DFDFDF] px-3.5 text-xs font-semibold text-[#1A1A1A]"
					>
						Reset
					</button>
				</div>
			</div>

			{feedback && (
				<div
					className={`mb-4 px-4 py-3 rounded-[14px] text-sm font-medium border flex flex-wrap items-center justify-between gap-3 ${
						feedback.type === "success"
							? "bg-emerald-50 text-emerald-800 border-emerald-200"
							: "bg-red-50 text-red-700 border-red-200"
					}`}
				>
					<span>{feedback.text}</span>
					<div className="flex items-center gap-2">
						{archivePromptJobId !== null && (
							<button
								type="button"
								onClick={() => {
									const target = jobs.find((j) => j.id === archivePromptJobId);
									if (target) void handleStatusTransition(target, "ARCHIVED");
								}}
								className="px-3 py-1.5 rounded-[10px] bg-[#1A1A1A] text-white text-xs font-semibold hover:bg-black cursor-pointer"
							>
								Archive job now
							</button>
						)}
						<button
							type="button"
							onClick={() => {
								setFeedback(null);
								setArchivePromptJobId(null);
							}}
							aria-label="Dismiss notice"
							className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
						>
							✕
						</button>
					</div>
				</div>
			)}

			<div className="flex-1 min-h-0 overflow-y-auto pr-1">
				{loading ? (
					<p className="text-[#1A1A1A]/70">Loading job postings...</p>
				) : error ? (
					<p className="text-red-600">{error}</p>
				) : filteredJobs.length === 0 ? (
					<div className="bg-white rounded-[24px] p-10 text-center border border-[#EDEDED]">
						<h2 className="text-lg font-semibold text-[#1A1A1A]">
							No job postings match this view
						</h2>
						<p className="text-sm text-[#1A1A1A]/60 mt-1">
							Create a new posting or switch status filters to see other roles.
						</p>
					</div>
				) : (
					<div className="space-y-3">
						{filteredJobs.map((job) => {
							const isBusy = busyJobId === job.id;

							return (
								<div
									key={job.id}
									className="bg-white rounded-[22px] p-5 border border-[#EDEDED] flex flex-col gap-3"
								>
									<div className="flex flex-wrap items-start justify-between gap-4">
										<div className="min-w-0 flex-1">
											<div className="flex flex-wrap items-center gap-2.5">
												<h2 className="text-lg font-bold text-[#1A1A1A]">
													{job.title}
												</h2>
												<span
													className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${jobStatusBadgeStyle(
														job.status
													)}`}
												>
													{job.status ?? "OPEN"}
												</span>
											</div>
											<p className="text-xs text-[#1A1A1A]/65 mt-1">
												{[
													job.location ?? "Location flexible",
													job.workArrangement
														? workArrangementLabels[job.workArrangement]
														: null,
													job.employmentType
														? formatEmploymentType(job.employmentType)
														: null,
													formatSalary(job.salaryMin, job.salaryMax),
													job.deadline
														? `Deadline: ${new Date(job.deadline).toLocaleDateString()}`
														: null,
												]
													.filter(Boolean)
													.join(" · ")}
											</p>
										</div>

										<div className="flex flex-wrap items-center gap-2">
											<Link
												href={`/dashboard/applications?jobId=${job.id}`}
												className="px-3.5 py-2 rounded-[10px] bg-[#1A1A1A] text-white text-xs font-semibold hover:bg-black"
											>
												Kanban pipeline →
											</Link>

											{isStaff && (
												<>
													<button
														type="button"
														onClick={() => openEditModal(job)}
														disabled={isBusy}
														className="px-3.5 py-2 rounded-[10px] bg-[#EDEDED] hover:bg-[#DFDFDF] text-xs font-semibold text-[#1A1A1A] cursor-pointer"
													>
														Edit
													</button>

													{job.status !== "OPEN" && (
														<button
															type="button"
															disabled={isBusy}
															onClick={() => void handleStatusTransition(job, "OPEN")}
															className="px-3 py-2 rounded-[10px] border border-emerald-200 text-emerald-700 hover:bg-emerald-50 text-xs font-semibold cursor-pointer"
														>
															Publish
														</button>
													)}

													{job.status === "OPEN" && (
														<button
															type="button"
															disabled={isBusy}
															onClick={() => void handleStatusTransition(job, "CLOSED")}
															className="px-3 py-2 rounded-[10px] border border-neutral-300 text-neutral-700 hover:bg-neutral-100 text-xs font-semibold cursor-pointer"
														>
															Close
														</button>
													)}

													{job.status !== "ARCHIVED" && (
														<button
															type="button"
															disabled={isBusy}
															onClick={() => void handleStatusTransition(job, "ARCHIVED")}
															className="px-3 py-2 rounded-[10px] border border-purple-200 text-purple-700 hover:bg-purple-50 text-xs font-semibold cursor-pointer"
														>
															Archive
														</button>
													)}

													{confirmDeleteId === job.id ? (
														<div className="flex items-center gap-1.5">
															<button
																type="button"
																disabled={isBusy}
																onClick={() => void handleDelete(job)}
																className="px-3 py-2 rounded-[10px] bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
															>
																{isBusy ? "Deleting..." : "Confirm delete"}
															</button>
															<button
																type="button"
																onClick={() => setConfirmDeleteId(null)}
																className="px-2.5 py-2 rounded-[10px] bg-[#F5F5F5] text-xs font-medium cursor-pointer"
															>
																Cancel
															</button>
														</div>
													) : (
														<button
															type="button"
															disabled={isBusy}
															onClick={() => setConfirmDeleteId(job.id)}
															className="px-3 py-2 rounded-[10px] border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold cursor-pointer"
														>
															Delete
														</button>
													)}
												</>
											)}
										</div>
									</div>

									{job.description && (
										<p className="text-xs text-[#1A1A1A]/75 line-clamp-2">
											{job.description}
										</p>
									)}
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
				ariaLabel="Job posting pages"
				onPageChange={(nextPage) => setListParam("page", nextPage <= 1 ? "" : String(nextPage))}
			/>

			{modalOpen &&
				createPortal(
					<div
						onClick={() => {
							if (!saving) setModalOpen(false);
						}}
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
								disabled={saving}
								onClick={() => setModalOpen(false)}
								aria-label="Close"
								className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#EDEDED] hover:bg-[#D9D9D9] disabled:opacity-50 cursor-pointer"
							>
								✕
							</button>

							<h2 className="text-2xl font-bold text-[#1A1A1A] pr-10">
								{editingJob ? "Edit job posting" : "Create job posting"}
							</h2>

							<form onSubmit={handleSubmit} className="mt-6 space-y-4">
								<div>
									<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
										Job Title *
									</label>
									<input
										type="text"
										required
										maxLength={250}
										value={form.title}
										onChange={(e) =>
											setForm((prev) => ({ ...prev, title: e.target.value }))
										}
										placeholder="e.g. Senior Full-Stack Engineer"
										className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
									/>
								</div>

								<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
									<div>
										<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
											Location
										</label>
										<input
											type="text"
											maxLength={250}
											value={form.location}
											onChange={(e) =>
												setForm((prev) => ({ ...prev, location: e.target.value }))
											}
											placeholder="e.g. Casablanca / Remote"
											className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
										/>
									</div>

									<div>
										<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
											Employment Type
										</label>
										<select
											value={form.employmentType}
											onChange={(e) =>
												setForm((prev) => ({
													...prev,
													employmentType: e.target.value as EmploymentType | "",
												}))
											}
											className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3 text-sm bg-white outline-none focus:border-[#1A1A1A]"
										>
											<option value="">Not specified</option>
											{EMPLOYMENT_TYPES.map((t) => (
												<option key={t} value={t}>
													{formatEmploymentType(t)}
												</option>
											))}
										</select>
									</div>

									<div>
										<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
											Work Arrangement *
										</label>
										<select
											required
											value={form.workArrangement}
											onChange={(e) =>
												setForm((prev) => ({
													...prev,
													workArrangement: e.target.value as NonNullable<Job["workArrangement"]>,
												}))
											}
											className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3 text-sm bg-white outline-none focus:border-[#1A1A1A]"
										>
											<option value="ON_SITE">On-site</option>
											<option value="HYBRID">Hybrid</option>
											<option value="REMOTE">Remote</option>
										</select>
									</div>
								</div>

								<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
									<div>
										<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
											Status
										</label>
										<select
											value={form.status}
											onChange={(e) =>
												setForm((prev) => ({
													...prev,
													status: e.target.value as JobStatus,
												}))
											}
											className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3 text-sm bg-white outline-none focus:border-[#1A1A1A]"
										>
											{JOB_STATUSES.map((s) => (
												<option key={s} value={s}>
													{s}
												</option>
											))}
										</select>
									</div>

									<div>
										<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
											Min Salary (MAD)
										</label>
										<input
											type="number"
											min={0}
											max={MAX_SALARY_INT}
											step={1}
											value={form.salaryMin}
											onChange={(e) =>
												setForm((prev) => ({ ...prev, salaryMin: e.target.value }))
											}
											placeholder="e.g. 15000"
											className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
										/>
									</div>

									<div>
										<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
											Max Salary (MAD)
										</label>
										<input
											type="number"
											min={0}
											max={MAX_SALARY_INT}
											step={1}
											value={form.salaryMax}
											onChange={(e) =>
												setForm((prev) => ({ ...prev, salaryMax: e.target.value }))
											}
											placeholder="e.g. 25000"
											className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
										/>
									</div>
								</div>

								<div>
									<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
										Application Deadline (local time, saved as UTC)
									</label>
									<input
										type="datetime-local"
										value={form.deadline}
										onChange={(e) =>
											setForm((prev) => ({ ...prev, deadline: e.target.value }))
										}
										className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
									/>
								</div>

								<div>
									<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
										Description
									</label>
									<textarea
										ref={descriptionRef}
										rows={5}
										value={form.description}
										readOnly={aiBusy}
										onChange={(e) =>
											setForm((prev) => ({
												...prev,
												description: e.target.value,
											}))
										}
										placeholder="Role responsibilities, requirements, and perks..."
										className="w-full rounded-[12px] border border-[#DEDEDE] p-3.5 text-sm outline-none focus:border-[#1A1A1A] read-only:bg-[#FAFAFA]"
									/>
									<AiJobAssistant
										currentJob={{
											title: form.title,
											description: form.description,
											location: form.location,
											employmentType: form.employmentType,
											workArrangement: form.workArrangement,
											salaryMin: form.salaryMin,
											salaryMax: form.salaryMax,
											deadline: form.deadline,
											skills: jobSkills.map((item) => item.skill.name),
										}}
										availableSkills={skillCatalog.map((skill) => skill.name)}
										disabled={saving}
										onApplyFields={handleApplyAiFields}
										onDescriptionChunk={handleAiDescriptionChunk}
										onPromptWindowChange={setAiPromptOpen}
										onBusyChange={setAiBusy}
									/>
								</div>

								<div className="rounded-[16px] border border-[#EAEAEA] bg-[#FAFAFA] p-4 space-y-3">
									<div className="flex items-center justify-between gap-2">
										<span className="text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70">
											Job Skills
										</span>
										<label className="inline-flex items-center gap-1.5 text-xs text-[#1A1A1A]/75 cursor-pointer">
											<input
												type="checkbox"
												checked={selectedSkillRequired}
												onChange={(e) => setSelectedSkillRequired(e.target.checked)}
												className="accent-[#1A1A1A] cursor-pointer"
											/>
											Mark added skills as required
										</label>
									</div>

									{skillsLoading ? (
										<p className="text-xs text-[#1A1A1A]/60">Loading skills...</p>
									) : jobSkills.length === 0 ? (
										<p className="text-xs text-[#1A1A1A]/55">No skills attached yet.</p>
									) : (
										<div className="flex flex-wrap gap-2">
											{jobSkills.map((item) => (
												<span
													key={item.skillId}
													className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
														item.isRequired
															? "bg-[#1A1A1A] text-white border-[#1A1A1A]"
															: "bg-white text-[#1A1A1A] border-[#D4D4D4]"
													}`}
												>
													<span>{item.skill.name}</span>
													<span className="opacity-70 text-[10px]">
														{item.isRequired ? "Req" : "Pref"}
													</span>
													<button
														type="button"
														disabled={skillActionBusy}
														onClick={() => void handleRemoveSkill(item.skillId)}
														aria-label={`Remove ${item.skill.name}`}
														className="ml-0.5 hover:opacity-75 disabled:opacity-40 cursor-pointer"
													>
														✕
													</button>
												</span>
											))}
										</div>
									)}

									<div className="flex flex-wrap gap-2">
										<select
											value={selectedSkillId}
											onChange={(e) => setSelectedSkillId(e.target.value)}
											disabled={skillActionBusy}
											className="flex-1 min-w-[180px] h-10 rounded-[10px] border border-[#DEDEDE] px-3 text-xs bg-white outline-none focus:border-[#1A1A1A]"
										>
											<option value="">Select skill from catalog...</option>
											{skillCatalog
												.filter((s) => !jobSkills.some((js) => js.skillId === s.id))
												.map((s) => (
													<option key={s.id} value={s.id}>
														{s.name}
													</option>
												))}
										</select>
										<button
											type="button"
											disabled={!selectedSkillId || skillActionBusy}
											onClick={() => void handleAttachSelectedSkill()}
											className="px-3.5 h-10 rounded-[10px] bg-[#1A1A1A] text-white text-xs font-semibold hover:bg-black disabled:opacity-40 cursor-pointer"
										>
											+ Attach
										</button>
									</div>

									<div className="flex flex-wrap gap-2">
										<input
											type="text"
											maxLength={100}
											value={newSkillName}
											onChange={(e) => setNewSkillName(e.target.value)}
											placeholder="Or create a new skill (e.g. Kubernetes)..."
											className="flex-1 min-w-[180px] h-10 rounded-[10px] border border-[#DEDEDE] bg-white px-3 text-xs outline-none focus:border-[#1A1A1A]"
										/>
										<button
											type="button"
											disabled={!newSkillName.trim() || skillActionBusy}
											onClick={() => void handleCreateAndAttachSkill()}
											className="px-3.5 h-10 rounded-[10px] bg-[#EDEDED] text-[#1A1A1A] text-xs font-semibold hover:bg-[#DFDFDF] disabled:opacity-40 cursor-pointer"
										>
											+ Create &amp; attach
										</button>
									</div>

									{skillError && <p className="text-xs text-red-600">{skillError}</p>}
								</div>

								{formError && <p className="text-sm text-red-600">{formError}</p>}

								<div className="flex justify-end gap-2 pt-2">
									<button
										type="button"
										disabled={saving}
										onClick={() => setModalOpen(false)}
										className="px-5 py-2.5 rounded-[12px] bg-[#EDEDED] hover:bg-[#DFDFDF] text-sm font-semibold text-[#1A1A1A] disabled:opacity-50 cursor-pointer"
									>
										Cancel
									</button>
									<button
										type="submit"
										disabled={saving || aiBusy}
										className="px-6 py-2.5 rounded-[12px] bg-[#1A1A1A] hover:bg-black text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
									>
										{saving
											? "Saving..."
											: editingJob
												? "Save changes"
												: "Create posting"}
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
