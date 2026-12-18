"use client";
import { Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Avatar from "@/components/ui/Avatar";
import Button, { buttonStyles } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import EmptyState from "@/components/ui/EmptyState";
import FeedbackMessage, { type Feedback } from "@/components/ui/FeedbackMessage";
import FilterTabs from "@/components/ui/FilterTabs";
import Input from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import Select from "@/components/ui/Select";
import Badge, { type BadgeTone } from "@/components/ui/Badge";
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
	saveJobSkills,
	createJob,
	deleteJob,
	formatEmploymentType,
	formatSalary,
	getJobsPage,
	getJobSkills,
	getSkills,
	JOB_STATUSES,
	updateJob,
	workArrangementLabels,
	type EmploymentType,
	type Job,
	type JobPayload,
	type DraftSkill,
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

const jobTones: Record<JobStatus, BadgeTone> = {
	DRAFT: "warning",
	OPEN: "success",
	CLOSED: "neutral",
	ARCHIVED: "neutral",
};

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
	const [originalSkills, setOriginalSkills] = useState<JobSkill[]>([]);
	const [jobSkills, setJobSkills] = useState<DraftSkill[]>([]);
	const [skillsLoading, setSkillsLoading] = useState(false);
	const [selectedSkillName, setSelectedSkillName] = useState("");
	const [selectedSkillRequired, setSelectedSkillRequired] = useState(true);
	const [newSkillName, setNewSkillName] = useState("");
	const [skillLoadError, setSkillLoadError] = useState("");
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

	function openEditor(job: Job | null) {
		setEditingJob(job);
		setForm(job ? formFromJob(job) : EMPTY_FORM);
		setFormError("");
		setAiBusy(false);
		setOriginalSkills([]);
		setJobSkills([]);
		setSkillCatalog([]);
		setSkillLoadError("");
		setSelectedSkillName("");
		setSelectedSkillRequired(true);
		setNewSkillName("");
		setSkillError("");
		setModalOpen(true);
		setSkillsLoading(true);
	}

	useEffect(() => {
		if (!modalOpen || !skillsLoading) return;
		let current = true;
		Promise.all([getSkills(), editingJob ? getJobSkills(editingJob.id) : []])
			.then(([catalog, attached]) => {
				if (!current) return;
				setSkillCatalog(catalog);
				setOriginalSkills(attached);
				setJobSkills(attached.map(({ skill, isRequired }) => ({ name: skill.name, isRequired })));
			})
			.catch((err: unknown) => {
				if (current) setSkillLoadError(err instanceof Error ? err.message : "Could not load skills.");
			})
			.finally(() => { if (current) setSkillsLoading(false); });
		return () => { current = false; };
	}, [modalOpen, editingJob, skillsLoading]);

	function stageSkills(suggestions: DraftSkill[]) {
		const catalog = new Map(skillCatalog.map((skill) => [skill.name.toLowerCase(), skill.name]));
		const attached = new Set(jobSkills.map((item) => item.name.toLowerCase()));
		const additions: DraftSkill[] = [];
		for (const { name, isRequired } of suggestions) {
			const key = name.trim().toLowerCase();
			if (!key || attached.has(key)) continue;
			attached.add(key);
			additions.push({ name: catalog.get(key) ?? name.trim(), isRequired });
		}
		setSkillError("");
		if (additions.length) setJobSkills((prev) => [...prev, ...additions]);
		return additions.length;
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
			const count = stageSkills(fields.skills);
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

	function attachSkill(name: string) {
		if (!stageSkills([{ name, isRequired: selectedSkillRequired }])) {
			setSkillError("This skill is already attached.");
			return;
		}
		if (name === selectedSkillName) setSelectedSkillName("");
		if (name === newSkillName) setNewSkillName("");
	}

	async function handleSubmit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		if (saving || aiBusy || skillsLoading || skillLoadError) return;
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
			const saved = editingJob ? await updateJob(editingJob.id, payload) : await createJob(payload);
			void refreshJobs(() => true, false);
			try {
				await saveJobSkills(saved.id, originalSkills, jobSkills, skillCatalog);
				setFeedback({
					kind: "success",
					message: `${editingJob ? "Updated" : "Created"} job "${saved.title}".`,
				});
			} catch (err) {
				const reason = err instanceof Error ? err.message : "Skill update failed.";
				setFeedback({
					kind: "error",
					message: `Job "${saved.title}" was saved, but not all skills were saved. ${reason} Edit the posting to retry.`,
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
	const skillsDisabled = saving || skillsLoading || Boolean(skillLoadError) || aiBusy;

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
												{job.createdBy && (
													<Avatar userId={job.createdBy} initials="HR" alt="Job poster avatar" size="xs" />
												)}
												<h2 className="text-lg font-bold text-primary-dark">
													{job.title}
												</h2>
												<Badge tone={jobTones[job.status ?? "OPEN"]}>{job.status ?? "OPEN"}</Badge>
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
				<Modal title={editingJob ? "Edit job posting" : "Create job posting"} locked={saving} onClose={() => setModalOpen(false)}>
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
							skills: jobSkills.map((item) => item.name),
						}}
						availableSkills={skillCatalog.map((skill) => skill.name)}
						disabled={saving || skillsLoading || Boolean(skillLoadError)}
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
										disabled={skillsDisabled}
										checked={selectedSkillRequired}
										onChange={(e) => setSelectedSkillRequired(e.target.checked)}
										className="accent-primary cursor-pointer"
									/>
									Mark added skills as required
								</label>
							</div>

							{skillLoadError ? (
								<div className="flex flex-wrap items-center gap-2">
									<FeedbackMessage>{skillLoadError}</FeedbackMessage>
									<Button type="button" size="xs" variant="outline" onClick={() => {
										setSkillLoadError("");
										setSkillsLoading(true);
									}}>
										Retry loading skills
									</Button>
								</div>
							) : skillsLoading ? (
								<p className="text-xs text-primary-dark/70">Loading skills...</p>
							) : jobSkills.length === 0 ? (
								<p className="text-xs text-primary-dark/70">No skills attached yet.</p>
							) : (
								<div className="flex flex-wrap gap-2">
									{jobSkills.map((item) => (
										<Badge key={item.name} tone={item.isRequired ? "primary" : "outline"}>
											<span className="min-w-0 [overflow-wrap:anywhere]">{item.name}</span>
											<span className="opacity-70 text-[10px]">
												{item.isRequired ? "Req" : "Pref"}
											</span>
											<button
												type="button"
												disabled={skillsDisabled}
												onClick={() => {
													setSkillError("");
													setJobSkills((prev) => prev.filter((entry) => entry !== item));
												}}
												aria-label={`Remove ${item.name}`}
												className="ml-0.5 hover:opacity-75 disabled:opacity-40 cursor-pointer"
											>
												✕
											</button>
										</Badge>
									))}
								</div>
							)}

							<div className="grid items-center gap-2 sm:grid-cols-[1fr_auto]">
								<Select
									aria-label="Skill from catalog"
									placeholder="Select skill from catalog..."
									className={filterControl}
									value={selectedSkillName}
									onChange={(e) => setSelectedSkillName(e.target.value)}
									disabled={skillsDisabled}
									options={skillCatalog
										.filter((skill) => !jobSkills.some((item) => item.name.toLowerCase() === skill.name.toLowerCase()))
										.map((skill) => ({ value: skill.name, label: skill.name }))}
								/>
								<Button type="button" size="sm" disabled={!selectedSkillName || skillsDisabled} onClick={() => attachSkill(selectedSkillName)}>
									+ Attach
								</Button>
								<Input compact label="New skill" disabled={skillsDisabled} maxLength={100} value={newSkillName}
									onChange={(e) => setNewSkillName(e.target.value)} placeholder="New skill (e.g. Kubernetes)" />
								<Button type="button" size="sm" variant="outline" disabled={!newSkillName.trim() || skillsDisabled}
									onClick={() => attachSkill(newSkillName)}>
									+ Create &amp; attach
								</Button>
							</div>
							<FeedbackMessage>{skillError}</FeedbackMessage>
						</div>
						<FeedbackMessage>{formError}</FeedbackMessage>
						<div className="flex flex-wrap justify-end gap-2 pt-2">
							<Button type="button" size="sm" variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Cancel</Button>
							<Button type="submit" size="sm" disabled={skillsDisabled}>
								{saving ? "Saving..." : editingJob ? "Save changes" : "Create posting"}
							</Button>
						</div>
					</form>
				</Modal>
			)}
		</div>
	);
}
