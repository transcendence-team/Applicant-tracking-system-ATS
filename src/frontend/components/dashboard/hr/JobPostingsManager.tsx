"use client";
import { Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Button, { buttonStyles } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import EmptyState from "@/components/ui/EmptyState";
import FeedbackMessage, { type Feedback } from "@/components/ui/FeedbackMessage";
import FilterTabs from "@/components/ui/FilterTabs";
import Input from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import Select from "@/components/ui/Select";
import Tag from "@/components/ui/Tag";
import Textarea from "@/components/ui/Textarea";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { useSocket, type JobStatus } from "@/hooks/useSocket";
import { ApiError } from "@/utils/api";
import Pagination from "@/components/ui/Pagination";
import AiJobAssistant, { type JobDraftFieldsPayload } from "@/components/dashboard/hr/AiJobAssistant";
import { FilterField, filterControl } from "@/components/ui/FilterBar";
import JobFilterBar, { arrangementOptions, employmentOptions, setJobFilter } from "@/components/dashboard/JobFilterBar";
import { buildCleanSearchParams } from "@/utils/pagination";
import {
	addJobSkill,
	createJob,
	createSkill,
	deleteJob,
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
const statusOptions = JOB_STATUSES.map((value) => ({ value, label: value }));
const statusTabs = [{ value: "ALL", label: "All" }, ...statusOptions] as const;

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

export default function JobPostings() {
	return (
		<Suspense fallback={<p className="text-primary-dark/70">Loading job postings...</p>}>
			<ManageJobsPage />
		</Suspense>
	);
}

function ManageJobsPage() {
	const { loading: authLoading, isStaff } = useAuth();
	const { onSocketEvent } = useSocket();
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const queryString = searchParams.toString();
	const page = Math.max(1, Number(searchParams.get("page")) || 1);
	const hasTextSearch = Boolean(searchParams.get("q") || searchParams.get("location"));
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
	const [deleteTarget, setDeleteTarget] = useState<Job | null>(null);
	const [archivePromptJobId, setArchivePromptJobId] = useState<number | null>(null);
	const [feedback, setFeedback] = useState<Feedback | null>(null);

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

	async function loadSkillCatalog(): Promise<void> {
		try {
			const catalog = await getSkills();
			setSkillCatalog(catalog);
		} catch {
			// Catalog will remain empty; error shown only on user action
		}
	}

	function openEditor(job: Job | null) {
		setEditingJob(job);
		setForm(job ? formFromJob(job) : EMPTY_FORM);
		setFormError("");
		setAiBusy(false);
		setJobSkills([]);
		setSelectedSkillId("");
		setSelectedSkillRequired(true);
		setNewSkillName("");
		setSkillError("");
		setModalOpen(true);
		void loadSkillCatalog();
		setSkillsLoading(Boolean(job));
	}

	useEffect(() => {
		if (!modalOpen || !editingJob) return;
		let current = true;
		void getJobSkills(editingJob.id)
			.then((skills) => { if (current) setJobSkills(skills); })
			.catch(() => { if (current) setSkillError("Could not load attached skills."); })
			.finally(() => { if (current) setSkillsLoading(false); });
		return () => { current = false; };
	}, [modalOpen, editingJob]);

	async function applyAiSuggestedSkills(suggested: NonNullable<JobDraftFieldsPayload["skills"]>): Promise<number> {
		let catalog = skillCatalog;
		if (catalog.length === 0) {
			catalog = await getSkills().catch(() => []);
			if (catalog.length > 0) setSkillCatalog(catalog);
		}
		const byName = new Map(catalog.map((s) => [s.name.toLowerCase(), s]));
		const attached = new Set(jobSkills.map((item) => item.skill.name.toLowerCase()));
		let added = 0;

		for (const { name, isRequired } of suggested) {
			const key = name.trim().toLowerCase();
			if (!key || attached.has(key)) continue;

			let skill = byName.get(key);
			if (!skill) {
				try {
					const created = await createSkill(name.trim().slice(0, 100));
					skill = created;
					byName.set(created.name.toLowerCase(), created);
					setSkillCatalog((prev) =>
						prev.some((s) => s.id === created.id) ? prev : [...prev, created].sort((a, b) => a.name.localeCompare(b.name)),
					);
				} catch (err) {
					if (err instanceof ApiError && err.code === "SKILL_EXISTS") {
						const latest = await getSkills().catch(() => []);
						setSkillCatalog(latest);
						latest.forEach((s) => byName.set(s.name.toLowerCase(), s));
						skill = byName.get(key);
					}
				}
			}
			if (!skill) continue;

			try {
				const entry: JobSkill = editingJob
					? await addJobSkill(editingJob.id, { skillId: skill.id, isRequired })
					: { jobId: 0, skillId: skill.id, isRequired, importance: null, skill };
				attached.add(key);
				setJobSkills((prev) => (prev.some((item) => item.skillId === entry.skillId) ? prev : [...prev, entry]));
				added += 1;
			} catch {
				// Best-effort skill attach
			}
		}
		return added;
	}

	async function handleApplyAiFields(fields: JobDraftFieldsPayload): Promise<string[]> {
		const applied: string[] = [];
		const patch: Partial<JobFormState> = {};

		if (fields.title) { patch.title = fields.title; applied.push("Title"); }
		if (fields.location) { patch.location = fields.location; applied.push("Location"); }
		if (fields.employmentType) { patch.employmentType = fields.employmentType; applied.push("Employment type"); }
		if (fields.workArrangement) { patch.workArrangement = fields.workArrangement; applied.push("Work arrangement"); }
		if (fields.salaryMin !== null || fields.salaryMax !== null) {
			if (fields.salaryMin !== null) patch.salaryMin = String(fields.salaryMin);
			if (fields.salaryMax !== null) patch.salaryMax = String(fields.salaryMax);
			applied.push("Salary");
		}
		if (fields.deadline) {
			patch.deadline = fields.deadline;
			applied.push("Deadline");
		}
		if (Object.keys(patch).length > 0) setForm((prev) => ({ ...prev, ...patch }));

		if (fields.skills?.length) {
			const count = await applyAiSuggestedSkills(fields.skills);
			if (count > 0) applied.push(`${count} skill${count === 1 ? "" : "s"}`);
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
					kind: "success",
					message: `Updated job "${updated.title}".`,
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
					kind: "success",
					message: `Created job "${created.title}".`,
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
				kind: "success",
				message: `"${updated.title}" moved to ${nextStatus}.`,
			});
		} catch (err) {
			setFeedback({
				kind: "error",
				message:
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
			setFeedback({
				kind: "success",
				message: `Deleted job "${job.title}".`,
			});
		} catch (err) {
			if (err instanceof ApiError && err.code === "JOB_HAS_APPLICATIONS") {
				setArchivePromptJobId(job.id);
				setFeedback({
					kind: "error",
					message: `"${job.title}" already has applications and cannot be deleted. Archive it instead.`,
				});
			} else {
				setFeedback({
					kind: "error",
					message:
						err instanceof ApiError
							? err.message
							: "Could not delete job posting.",
				});
			}
		} finally {
			setDeleteTarget(null);
			setBusyJobId(null);
		}
	}

	if (!authLoading && !isStaff) {
		return (
			<div className="bg-white rounded-[24px] p-10 border border-primary/15 max-w-xl">
				<h1 className="text-2xl font-bold text-primary-dark">Access restricted</h1>
				<p className="text-sm text-primary-dark/70 mt-2">
					Job postings management is available to HR recruiters and administrators only.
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

	function field(key: keyof JobFormState) {
		return {
			value: form[key],
			onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
				const value = event.target.value;
				setForm((prev) => ({ ...prev, [key]: value }));
			},
		};
	}

	const archiveTarget = jobs.find((job) => job.id === archivePromptJobId);
	const skillsDisabled = saving || skillActionBusy || skillsLoading || aiBusy;

	return (
		<div className="flex h-full min-h-0 flex-col">
			<PageHeader
				title="Job postings"
				subtitle={loading ? "Loading..." : `${total} posting${total === 1 ? "" : "s"}`}
				action={<Button type="button" size="sm" onClick={() => openEditor(null)}>+ New job posting</Button>}
			/>
			<div className="mb-3">
				<FilterTabs
					label="Job posting status"
					options={statusTabs}
					value={statusFilter}
					onChange={(status) => setJobFilter("status", status === "ALL" ? "" : status)}
					balanceRows
					compact
				/>
			</div>
			<JobFilterBar view="postings" />

			{feedback && (
				<FeedbackMessage
					kind={feedback.kind}
					className="mb-4"
					onDismiss={() => {
						setFeedback(null);
						setArchivePromptJobId(null);
					}}
				>
					{feedback.message}
					{archiveTarget && (
						<Button type="button" size="xs" onClick={() => void handleStatusTransition(archiveTarget, "ARCHIVED")}>
							Archive job now
						</Button>
					)}
				</FeedbackMessage>
			)}

			<div className="min-h-0 flex-1 overflow-y-auto pr-1">
				{loading ? (
					<FeedbackMessage kind="info">Loading job postings...</FeedbackMessage>
				) : error ? (
					<FeedbackMessage>{error}</FeedbackMessage>
				) : jobs.length === 0 ? (
					<EmptyState bordered title="No job postings match this view"
						description="Create a new posting or switch status filters to see other roles." />
				) : (
					<div className="space-y-3">
						{jobs.map((job) => {
							const isBusy = busyJobId === job.id;

							return (
								<div
									key={job.id}
									className="bg-white rounded-[22px] p-4 sm:p-5 [overflow-wrap:anywhere] border border-primary/15 flex flex-col gap-3"
								>
									<div className="flex flex-wrap items-start justify-between gap-4">
										<div className="min-w-0 flex-auto sm:flex-[1_1_16rem]">
											<div className="flex flex-wrap items-center gap-2.5">
												<h2 className="text-lg font-bold text-primary-dark">
													{job.title}
												</h2>
												<Tag variant="badge" className={jobStatusBadgeStyle(job.status)}>{job.status ?? "OPEN"}</Tag>
											</div>
											<p className="text-xs text-primary-dark/65 mt-1">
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
												className={buttonStyles("primary", "xs")}
											>
												Kanban pipeline →
											</Link>
											<Button size="xs" variant="secondary" disabled={isBusy} onClick={() => openEditor(job)}>Edit</Button>
											<Button size="xs" variant="outline" disabled={isBusy}
												onClick={() => void handleStatusTransition(job, job.status === "OPEN" ? "CLOSED" : "OPEN")}>
												{job.status === "OPEN" ? "Close" : "Publish"}
											</Button>
											{job.status !== "ARCHIVED" && (
												<Button size="xs" variant="outline" disabled={isBusy} onClick={() => void handleStatusTransition(job, "ARCHIVED")}>
													Archive
												</Button>
											)}
											<Button size="xs" variant="dangerOutline" disabled={isBusy} onClick={() => setDeleteTarget(job)}>Delete</Button>
										</div>
									</div>

									{job.description && (
										<p className="text-xs text-primary-dark/75 line-clamp-2">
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
				onPageChange={(nextPage) => setJobFilter("page", nextPage <= 1 ? "" : String(nextPage))}
			/>

			{deleteTarget && (
				<ConfirmDialog
					title="Delete job posting?"
					description={`Delete “${deleteTarget.title}”? This cannot be undone.`}
					confirmLabel="Confirm delete"
					busyLabel="Deleting..."
					busy={busyJobId === deleteTarget.id}
					onConfirm={() => void handleDelete(deleteTarget)}
					onClose={() => setDeleteTarget(null)}
				/>
			)}

			{modalOpen && (
				<Modal title={editingJob ? "Edit job posting" : "Create job posting"} locked={saving || skillActionBusy} onClose={() => setModalOpen(false)}>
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
						disabled={saving || skillActionBusy || skillsLoading}
						onApplyFields={handleApplyAiFields}
						onDescriptionChunk={handleAiDescriptionChunk}
						onBusyChange={setAiBusy}
					/>
					<form onSubmit={handleSubmit} className="mt-4 space-y-4">
						<Input compact showLabel label="Job title" required maxLength={250}
							placeholder="e.g. Senior Full-Stack Engineer" {...field("title")} />
						<div className="grid gap-4 sm:grid-cols-2">
							<Input compact showLabel label="Location" maxLength={250}
								placeholder="e.g. Casablanca / Remote" {...field("location")} />
							<FilterField label="Employment type">
								<Select className={filterControl} options={employmentOptions} placeholder="Not specified" {...field("employmentType")} />
							</FilterField>
							<FilterField label="Work arrangement *">
								<Select required className={filterControl} options={arrangementOptions} {...field("workArrangement")} />
							</FilterField>
							<FilterField label="Status">
								<Select className={filterControl} options={statusOptions} {...field("status")} />
							</FilterField>
							<Input compact showLabel label="Min salary (MAD)" type="number" min={0} max={MAX_SALARY_INT}
								step={1} placeholder="e.g. 15000" {...field("salaryMin")} />
							<Input compact showLabel label="Max salary (MAD)" type="number" min={0} max={MAX_SALARY_INT}
								step={1} placeholder="e.g. 25000" {...field("salaryMax")} />
						</div>
						<Input compact showLabel label="Application deadline (local time, saved as UTC)" type="datetime-local"
							className="min-w-0" {...field("deadline")} />
						<Textarea compact label="Description" ref={descriptionRef} rows={5} readOnly={aiBusy}
							placeholder="Role responsibilities, requirements, and perks..." {...field("description")} />

						<div className="rounded-[16px] border border-primary/15 bg-primary-light p-4 space-y-3">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<span className="text-xs font-semibold uppercase tracking-wide text-primary-dark/70">
									Job Skills
								</span>
								<label className="inline-flex items-center gap-1.5 text-xs text-primary-dark/75 cursor-pointer">
									<input
										type="checkbox"
										checked={selectedSkillRequired}
										onChange={(e) => setSelectedSkillRequired(e.target.checked)}
										className="accent-primary cursor-pointer"
									/>
									Mark added skills as required
								</label>
							</div>

							{skillsLoading ? (
								<p className="text-xs text-primary-dark/70">Loading skills...</p>
							) : jobSkills.length === 0 ? (
								<p className="text-xs text-primary-dark/70">No skills attached yet.</p>
							) : (
								<div className="flex flex-wrap gap-2">
									{jobSkills.map((item) => (
										<span
											key={item.skillId}
											className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
												item.isRequired
													? "bg-primary text-white border-primary"
													: "bg-white text-primary-dark border-primary/25"
											}`}
										>
											<span className="min-w-0 [overflow-wrap:anywhere]">{item.skill.name}</span>
											<span className="opacity-70 text-[10px]">
												{item.isRequired ? "Req" : "Pref"}
											</span>
											<button
												type="button"
												disabled={skillsDisabled}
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

							<div className="grid items-center gap-2 sm:grid-cols-[1fr_auto]">
								<Select
									aria-label="Skill from catalog"
									placeholder="Select skill from catalog..."
									className={filterControl}
									value={selectedSkillId}
									onChange={(e) => setSelectedSkillId(e.target.value)}
									disabled={skillsDisabled}
									options={skillCatalog
										.filter((skill) => !jobSkills.some((item) => item.skillId === skill.id))
										.map((skill) => ({ value: skill.id, label: skill.name }))}
								/>
								<Button type="button" size="sm" disabled={!selectedSkillId || skillsDisabled} onClick={() => void handleAttachSelectedSkill()}>
									+ Attach
								</Button>
								<Input compact label="New skill" maxLength={100} value={newSkillName}
									onChange={(e) => setNewSkillName(e.target.value)} placeholder="New skill (e.g. Kubernetes)" />
								<Button type="button" size="sm" variant="outline" disabled={!newSkillName.trim() || skillsDisabled}
									onClick={() => void handleCreateAndAttachSkill()}>
									+ Create &amp; attach
								</Button>
							</div>
							<FeedbackMessage>{skillError}</FeedbackMessage>
						</div>
						<FeedbackMessage>{formError}</FeedbackMessage>
						<div className="flex flex-wrap justify-end gap-2 pt-2">
							<Button type="button" size="sm" variant="secondary" disabled={saving || skillActionBusy} onClick={() => setModalOpen(false)}>Cancel</Button>
							<Button type="submit" size="sm" disabled={saving || aiBusy || skillActionBusy}>
								{saving ? "Saving..." : editingJob ? "Save changes" : "Create posting"}
							</Button>
						</div>
					</form>
				</Modal>
			)}
		</div>
	);
}
