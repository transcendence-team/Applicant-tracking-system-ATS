"use client";
import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Tag from "@/components/dashboard/Tag";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/utils/api";
import {
	fetchMyResumes,
	getCachedResumes,
	rememberUploadedResume,
	statusBadgeStyle,
	submitApplication,
	uploadResumePdf,
	type ApplicationItem,
	type UploadedResume,
} from "@/utils/applications";
import { formatEmploymentType, formatPostedDate, formatSalary, type Job } from "@/utils/jobs";

export default function JobDetails({
	job,
	existingApplication,
	knownResumes,
	onApplied,
	onClose,
}: {
	job: Job;
	existingApplication?: ApplicationItem;
	knownResumes?: UploadedResume[];
	onApplied?: (application: ApplicationItem, resume: UploadedResume) => void;
	onClose: () => void;
}) {
	const { user, isStaff } = useAuth();
	const [applyingOpen, setApplyingOpen] = useState(false);
	const [cachedResumes] = useState<UploadedResume[]>(() =>
		user ? getCachedResumes(user.id) : []
	);
	const [serverResumes, setServerResumes] = useState<UploadedResume[]>([]);
	const mergedResumesMap = new Map<number, UploadedResume>();
	for (const r of [...serverResumes, ...cachedResumes, ...(knownResumes ?? [])]) {
		mergedResumesMap.set(r.id, r);
	}
	const resumes = [...mergedResumesMap.values()];
	const [selectedResumeId, setSelectedResumeId] = useState<number | "new">(() =>
		resumes.length > 0 ? resumes[0].id : "new"
	);

	useEffect(() => {
		if (!user || isStaff) return;
		let cancelled = false;
		fetchMyResumes()
			.then((items) => {
				if (cancelled || items.length === 0) return;
				setServerResumes(items);
				setSelectedResumeId((prev) => (prev === "new" ? items[0].id : prev));
			})
			.catch(() => {
				// Fall back to cached resumes silently
			});
		return () => {
			cancelled = true;
		};
	}, [user, isStaff]);
	const [now] = useState(() => Date.now());
	const [pdfFile, setPdfFile] = useState<File | null>(null);
	const [coverLetter, setCoverLetter] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [submitError, setSubmitError] = useState("");
	const [justApplied, setJustApplied] = useState<ApplicationItem | null>(null);

	useEffect(() => {
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") onClose();
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [onClose]);

	const activeApplication = justApplied ?? existingApplication;
	const deadlinePassed = job.deadline ? new Date(job.deadline).getTime() <= now : false;

	async function handleApplySubmit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		if (!user) return;
		setSubmitError("");
		setSubmitting(true);

		try {
			let resumeToUse: UploadedResume | undefined;

			if (selectedResumeId === "new") {
				if (!pdfFile) {
					setSubmitError("Select a PDF resume to upload.");
					setSubmitting(false);
					return;
				}
				if (pdfFile.type !== "application/pdf" && !pdfFile.name.toLowerCase().endsWith(".pdf")) {
					setSubmitError("Only PDF files (.pdf) are accepted.");
					setSubmitting(false);
					return;
				}
				if (pdfFile.size > 10 * 1024 * 1024) {
					setSubmitError("Resume PDF must be 10 MiB or smaller.");
					setSubmitting(false);
					return;
				}
				resumeToUse = await uploadResumePdf(pdfFile);
				rememberUploadedResume(user.id, resumeToUse);
			} else {
				resumeToUse = resumes.find((r) => r.id === selectedResumeId);
				if (!resumeToUse) {
					setSubmitError("Please choose or upload a valid resume.");
					setSubmitting(false);
					return;
				}
			}

			const trimmedCover = coverLetter.trim();
			const created = await submitApplication({
				jobId: job.id,
				resumeId: resumeToUse.id,
				...(trimmedCover ? { coverLetter: trimmedCover } : {}),
			});

			const enriched: ApplicationItem = {
				...created,
				job: {
					id: job.id,
					title: job.title,
					location: job.location,
					employmentType: job.employmentType,
					status: job.status ?? "OPEN",
				},
				resume: {
					id: resumeToUse.id,
					originalFilename: resumeToUse.originalFilename,
					uploadedAt: resumeToUse.uploadedAt,
				},
			};

			setJustApplied(enriched);
			setApplyingOpen(false);
			onApplied?.(enriched, resumeToUse);
		} catch (err) {
			setSubmitError(
				err instanceof ApiError ? err.message : "Could not submit your application."
			);
		} finally {
			setSubmitting(false);
		}
	}

	return createPortal(
		<div
			onClick={onClose}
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
					onClick={onClose}
					aria-label="Close"
					className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#EDEDED] hover:bg-[#D9D9D9] cursor-pointer"
				>
					✕
				</button>

				<h2 className="text-2xl md:text-3xl font-semibold pr-10">{job.title}</h2>
				<p className="text-sm text-[#1A1A1A]/70 mt-1">
					{[job.location ?? "Location flexible", formatPostedDate(job)].filter(Boolean).join(" · ")}
				</p>

				{job.employmentType && (
					<div className="flex flex-wrap gap-2 mt-4">
						<Tag>{formatEmploymentType(job.employmentType)}</Tag>
					</div>
				)}

				<p className="mt-4 text-sm">
					<span className="font-semibold">Salary:</span>{" "}
					{formatSalary(job.salaryMin, job.salaryMax)}
					<span className="mx-3">·</span>
					<span className="font-semibold">Deadline:</span>{" "}
					<span className={deadlinePassed ? "text-red-600 font-medium" : ""}>
						{job.deadline
							? `${new Date(job.deadline).toLocaleDateString()}${
									deadlinePassed ? " (Passed)" : ""
								}`
							: "No deadline"}
					</span>
				</p>

				<h3 className="mt-6 text-lg font-semibold">Description</h3>
				<p className="mt-1 text-sm text-[#1A1A1A]/85 whitespace-pre-line">
					{job.description ?? "No description provided."}
				</p>

				<div className="mt-8 pt-6 border-t border-[#EDEDED]">
					{isStaff ? (
						<div className="flex flex-wrap items-center justify-between gap-3">
							<p className="text-xs text-[#1A1A1A]/65">
								Recruiter view — manage candidates for this posting on the Kanban board.
							</p>
							<Link
								href={`/dashboard/applications?jobId=${job.id}`}
								onClick={onClose}
								className="px-5 py-2.5 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black"
							>
								Open Kanban pipeline →
							</Link>
						</div>
					) : activeApplication ? (
						<div className="p-4 rounded-[18px] bg-[#F5F5F5] flex flex-wrap items-center justify-between gap-3">
							<div>
								<div className="flex items-center gap-2">
									<span className="text-sm font-semibold text-[#1A1A1A]">
										Application submitted
									</span>
									<span
										className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusBadgeStyle(
											activeApplication.status.name
										)}`}
									>
										{activeApplication.status.name}
									</span>
								</div>
								<p className="text-xs text-[#1A1A1A]/65 mt-0.5">
									Applied on {new Date(activeApplication.appliedAt).toLocaleDateString()}
								</p>
							</div>
							<Link
								href="/dashboard/myapplications"
								onClick={onClose}
								className="px-4 py-2 rounded-[12px] bg-[#1A1A1A] text-white text-xs font-semibold hover:bg-black"
							>
								Track in My applications →
							</Link>
						</div>
					) : deadlinePassed ? (
						<p className="text-sm font-medium text-red-600 text-center">
							Applications are closed because the deadline for this role has passed.
						</p>
					) : !applyingOpen ? (
						<button
							type="button"
							onClick={() => setApplyingOpen(true)}
							className="w-full h-12 rounded-[14px] bg-[#1A1A1A] text-white font-semibold hover:bg-black cursor-pointer"
						>
							Apply for this position
						</button>
					) : (
						<form onSubmit={handleApplySubmit} className="space-y-4 p-5 rounded-[20px] bg-[#F5F5F5]">
							<div className="flex items-center justify-between">
								<h4 className="text-base font-bold text-[#1A1A1A]">Submit your application</h4>
								<button
									type="button"
									onClick={() => setApplyingOpen(false)}
									className="text-xs text-[#1A1A1A]/65 hover:text-[#1A1A1A] cursor-pointer"
								>
									Cancel
								</button>
							</div>

							{resumes.length > 0 && (
								<div className="space-y-2">
									<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70">
										Resume (PDF)
									</label>
									<select
										value={selectedResumeId === "new" ? "new" : String(selectedResumeId)}
										onChange={(e) =>
											setSelectedResumeId(
												e.target.value === "new" ? "new" : Number(e.target.value)
											)
										}
										className="w-full h-11 rounded-[12px] bg-white px-3 text-sm border border-[#DEDEDE]"
									>
										{resumes.map((r) => (
											<option key={r.id} value={r.id}>
												{r.originalFilename} (uploaded{" "}
												{new Date(r.uploadedAt).toLocaleDateString()})
											</option>
										))}
										<option value="new">+ Upload a new PDF resume</option>
									</select>
								</div>
							)}

							{(selectedResumeId === "new" || resumes.length === 0) && (
								<div>
									<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
										Upload PDF resume (max 10 MiB)
									</label>
									<input
										type="file"
										accept="application/pdf,.pdf"
										onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
										className="w-full text-sm file:mr-3 file:py-2 file:px-4 file:rounded-[10px] file:border-0 file:bg-[#1A1A1A] file:text-white file:text-xs file:font-semibold file:cursor-pointer bg-white p-2 rounded-[12px] border border-[#DEDEDE]"
									/>
								</div>
							)}

							<div>
								<div className="flex items-center justify-between mb-1.5">
									<label className="text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70">
										Cover letter (optional)
									</label>
									<span className="text-[11px] text-[#1A1A1A]/55">
										{coverLetter.length}/10000
									</span>
								</div>
								<textarea
									rows={4}
									maxLength={10000}
									value={coverLetter}
									onChange={(e) => setCoverLetter(e.target.value)}
									placeholder="Share why you're a great match for this role..."
									className="w-full rounded-[12px] bg-white p-3 text-sm border border-[#DEDEDE] focus:border-[#1A1A1A] outline-none"
								/>
							</div>

							{submitError && <p className="text-sm text-red-600">{submitError}</p>}

							<button
								type="submit"
								disabled={submitting}
								className="w-full h-11 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black disabled:opacity-50 cursor-pointer"
							>
								{submitting ? "Uploading & submitting..." : "Send application"}
							</button>
						</form>
					)}
				</div>
			</div>
		</div>,
		document.body
	);
}
