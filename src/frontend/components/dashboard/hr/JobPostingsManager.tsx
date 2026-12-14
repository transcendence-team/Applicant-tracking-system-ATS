"use client";
import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { useSocket, type JobStatus } from "@/hooks/useSocket";
import { ApiError } from "@/utils/api";
import {
	createJob,
	deleteJob,
	EMPLOYMENT_TYPES,
	formatEmploymentType,
	formatSalary,
	getJobById,
	getJobs,
	JOB_STATUSES,
	jobStatusBadgeStyle,
	updateJob,
	type EmploymentType,
	type Job,
	type JobPayload,
} from "@/utils/jobs";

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
	const { user, loading: authLoading, isStaff, isAdmin } = useAuth();
	const { onSocketEvent } = useSocket();
	const [jobs, setJobs] = useState<Job[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
	const [search, setSearch] = useState("");

	const [modalOpen, setModalOpen] = useState(false);
	const [editingJob, setEditingJob] = useState<Job | null>(null);
	const [form, setForm] = useState<JobFormState>(EMPTY_FORM);
	const [formError, setFormError] = useState("");
	const [saving, setSaving] = useState(false);

	const [busyJobId, setBusyJobId] = useState<number | null>(null);
	const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
	const [archivePromptJobId, setArchivePromptJobId] = useState<number | null>(null);
	const [feedback, setFeedback] = useState<{
		type: "success" | "error";
		text: string;
	} | null>(null);

	useEffect(() => {
		if (authLoading || !isStaff) return;
		let cancelled = false;

		getJobs({ auth: true })
			.then((data) => {
				if (cancelled) return;
				setJobs(data);
				setError("");
			})
			.catch((err) => {
				if (cancelled) return;
				setError(
					err instanceof ApiError ? err.message : "Could not load job postings."
				);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [authLoading, isStaff]);

	useEffect(() => {
		if (!isStaff) return;

		const upsert = async (jobId: number) => {
			try {
				const fresh = await getJobById(jobId, { auth: true });
				setJobs((prev) => {
					const exists = prev.some((j) => j.id === fresh.id);
					return exists
						? prev.map((j) => (j.id === fresh.id ? fresh : j))
						: [fresh, ...prev];
				});
			} catch {
				// Ignore if job was already deleted
			}
		};

		const offCreated = onSocketEvent("job:created", (p) => void upsert(p.jobId));
		const offUpdated = onSocketEvent("job:updated", (p) => void upsert(p.jobId));
		const offDeleted = onSocketEvent("job:deleted", (p) => {
			setJobs((prev) => prev.filter((j) => j.id !== p.jobId));
		});

		return () => {
			offCreated();
			offUpdated();
			offDeleted();
		};
	}, [isStaff, onSocketEvent]);

	useEffect(() => {
		if (!modalOpen) return;
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") setModalOpen(false);
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [modalOpen]);

	function canEditJob(job: Job): boolean {
		if (!user) return false;
		if (isAdmin) return true;
		return (
			typeof job.createdBy === "string" &&
			job.createdBy.toLowerCase() === user.id.toLowerCase()
		);
	}

	function openCreateModal() {
		setEditingJob(null);
		setForm(EMPTY_FORM);
		setFormError("");
		setModalOpen(true);
	}

	function openEditModal(job: Job) {
		setEditingJob(job);
		setForm(formFromJob(job));
		setFormError("");
		setModalOpen(true);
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
			if (!Number.isInteger(num) || num < 0) {
				throw new Error(`${label} must be a non-negative whole number.`);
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
				setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
				setFeedback({
					type: "success",
					text: `Updated job "${updated.title}".`,
				});
			} else {
				const created = await createJob(payload);
				setJobs((prev) => [created, ...prev.filter((j) => j.id !== created.id)]);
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
			setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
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
			setJobs((prev) => prev.filter((j) => j.id !== job.id));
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

	const query = search.trim().toLowerCase();
	const filteredJobs = jobs.filter((job) => {
		if (statusFilter !== "ALL" && job.status !== statusFilter) return false;
		if (!query) return true;
		return (
			job.title.toLowerCase().includes(query) ||
			(job.location ?? "").toLowerCase().includes(query)
		);
	});

	const countByStatus = (status: StatusFilter) =>
		status === "ALL"
			? jobs.length
			: jobs.filter((j) => j.status === status).length;

	return (
		<div className="h-full flex flex-col">
			<PageHeader
				title="Job postings"
				subtitle={
					loading
						? "Loading..."
						: `${filteredJobs.length} of ${jobs.length} posting${jobs.length === 1 ? "" : "s"}`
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
							onClick={() => setStatusFilter(status)}
							className={`px-3.5 py-1.5 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer ${
								statusFilter === status
									? "bg-[#1A1A1A] text-white"
									: "text-[#1A1A1A]/70 hover:text-[#1A1A1A]"
							}`}
						>
							{status === "ALL" ? "All" : status} ({countByStatus(status)})
						</button>
					))}
				</div>

				<input
					type="search"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					placeholder="Search by title or location..."
					className="h-10 w-full sm:w-64 rounded-[12px] bg-white border border-[#E5E5E5] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
				/>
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
							const owned = canEditJob(job);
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
												{!owned && (
													<span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#F5F5F5] text-[#1A1A1A]/60">
														View only
													</span>
												)}
											</div>
											<p className="text-xs text-[#1A1A1A]/65 mt-1">
												{[
													job.location ?? "Location flexible",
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

											{owned && (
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

			{modalOpen &&
				createPortal(
					<div
						onClick={() => setModalOpen(false)}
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
								onClick={() => setModalOpen(false)}
								aria-label="Close"
								className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#EDEDED] hover:bg-[#D9D9D9] cursor-pointer"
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
										rows={5}
										value={form.description}
										onChange={(e) =>
											setForm((prev) => ({
												...prev,
												description: e.target.value,
											}))
										}
										placeholder="Role responsibilities, requirements, and perks..."
										className="w-full rounded-[12px] border border-[#DEDEDE] p-3.5 text-sm outline-none focus:border-[#1A1A1A]"
									/>
								</div>

								{formError && <p className="text-sm text-red-600">{formError}</p>}

								<div className="flex justify-end gap-2 pt-2">
									<button
										type="button"
										onClick={() => setModalOpen(false)}
										className="px-5 py-2.5 rounded-[12px] bg-[#EDEDED] hover:bg-[#DFDFDF] text-sm font-semibold text-[#1A1A1A] cursor-pointer"
									>
										Cancel
									</button>
									<button
										type="submit"
										disabled={saving}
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
