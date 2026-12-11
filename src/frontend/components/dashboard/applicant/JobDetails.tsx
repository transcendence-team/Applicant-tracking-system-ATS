"use client"
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Tag from "@/components/ui/Tag";
import { submitApplication } from "@/utils/applications";
import {
	formatEmploymentType,
	formatPostedDate,
	formatSalary,
	getJobSkills,
	workArrangementLabels,
	type Job,
	type JobSkill,
} from "@/utils/jobs";
import { getResumes, uploadResume, validateResumeFile, type Resume } from "@/utils/resume";

export default function JobDetails({ job, onClose }: { job: Job; onClose: () => void }) {
	const router = useRouter();
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [skills, setSkills] = useState<JobSkill[]>([]);
	const [applying, setApplying] = useState(false);
	const [resumes, setResumes] = useState<Resume[]>([]);
	const [loadingResumes, setLoadingResumes] = useState(false);
	const [selectedResumeId, setSelectedResumeId] = useState<number | "">("");
	const [coverLetter, setCoverLetter] = useState("");
	const [uploading, setUploading] = useState(false);
	const [uploadProgress, setUploadProgress] = useState<number | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [submitted, setSubmitted] = useState(false);
	const [error, setError] = useState("");

	useEffect(() => {
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") onClose();
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [onClose]);

	useEffect(() => {
		let cancelled = false;
		getJobSkills(job.id)
			.then((data) => { if (!cancelled) setSkills(data); })
			.catch(() => {});
		return () => { cancelled = true; };
	}, [job.id]);

	async function openApplyForm() {
		setApplying(true);
		setError("");
		setLoadingResumes(true);
		try {
			const list = await getResumes();
			const sorted = [...list].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
			setResumes(sorted);
			if (sorted.length > 0) setSelectedResumeId(sorted[0].id);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not load your resumes.");
		} finally {
			setLoadingResumes(false);
		}
	}

	async function handleUploadResume(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file) return;

		const validationError = validateResumeFile(file);
		if (validationError) {
			setError(validationError);
			return;
		}

		setUploading(true);
		setUploadProgress(0);
		setError("");
		try {
			const created = await uploadResume(file, setUploadProgress);
			setResumes((prev) => [created, ...prev]);
			setSelectedResumeId(created.id);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not upload resume.");
		} finally {
			setUploading(false);
			setUploadProgress(null);
		}
	}

	async function handleApplySubmit(e: React.FormEvent) {
		e.preventDefault();
		if (selectedResumeId === "") {
			setError("Please select or upload a PDF resume before applying.");
			return;
		}
		setSubmitting(true);
		setError("");
		try {
			await submitApplication({
				jobId: job.id,
				resumeId: selectedResumeId,
				coverLetter,
			});
			setSubmitted(true);
			router.refresh();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not submit application.");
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
				className="relative w-full max-w-2xl max-h-[85vh] overflow-y-auto p-8 rounded-[30px] bg-white"
			>
				<button
					type="button"
					onClick={onClose}
					aria-label="Close"
					className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#EDEDED] hover:bg-[#D9D9D9] cursor-pointer"
				>
					✕
				</button>

				<h2 className="text-3xl font-semibold pr-10">{job.title}</h2>
				<p className="text-[#1A1A1A]/70">
					{[job.location, formatPostedDate(job)].filter(Boolean).join(" · ")}
				</p>

				{(job.employmentType || job.workArrangement) && (
					<div className="flex flex-wrap gap-2 mt-4">
						{job.employmentType && <Tag>{formatEmploymentType(job.employmentType)}</Tag>}
						{job.workArrangement && <Tag>{workArrangementLabels[job.workArrangement]}</Tag>}
					</div>
				)}

				<p className="mt-4 text-sm">
					<span className="font-semibold">Salary:</span> {formatSalary(job.salaryMin, job.salaryMax)}
					<span className="mx-3">·</span>
					<span className="font-semibold">Deadline:</span>{" "}
					{job.deadline ? new Date(job.deadline).toLocaleDateString() : "No deadline"}
				</p>

				{skills.length > 0 && (
					<div className="mt-5">
						<h3 className="text-sm font-semibold">Skills</h3>
						<div className="flex flex-wrap gap-2 mt-2">
							{skills.map((item) => (
								<Tag key={item.skillId}>{item.skill.name}</Tag>
							))}
						</div>
					</div>
				)}

				<h3 className="mt-6 text-lg font-semibold">Description</h3>
				<p className="mt-1 text-sm whitespace-pre-line">{job.description ?? "No description provided."}</p>

				{submitted ? (
					<div className="mt-8 rounded-[16px] bg-[#EDEDED] p-5 text-sm">
						<p className="font-semibold text-[#1A1A1A]">Application submitted!</p>
						<p className="mt-1 text-[#1A1A1A]/70">
							Your resume has been sent for review and AI evaluation.
						</p>
						<Link
							href="/dashboard/myapplications"
							onClick={onClose}
							className="mt-4 inline-block rounded-[12px] bg-[#1A1A1A] px-4 py-2 text-xs font-semibold text-white hover:bg-black"
						>
							View my applications
						</Link>
					</div>
				) : !applying ? (
					<button
						type="button"
						onClick={openApplyForm}
						className="mt-8 w-full h-12 rounded-[14px] bg-[#1A1A1A] text-white font-semibold hover:bg-black cursor-pointer"
					>
						Apply
					</button>
				) : (
					<form onSubmit={handleApplySubmit} className="mt-8 space-y-4 border-t border-[#D9D9D9] pt-6">
						<div className="flex items-center justify-between gap-2">
							<label htmlFor="resume-select" className="text-sm font-semibold">
								Select PDF Resume
							</label>
							<button
								type="button"
								disabled={uploading}
								onClick={() => fileInputRef.current?.click()}
								className="rounded-[10px] bg-[#EDEDED] px-3 py-1.5 text-xs font-medium text-[#1A1A1A] hover:bg-[#D9D9D9] cursor-pointer disabled:opacity-50"
							>
								{uploading ? "Uploading..." : "+ Upload new PDF"}
							</button>
							<input
								ref={fileInputRef}
								type="file"
								accept="application/pdf"
								onChange={handleUploadResume}
								className="hidden"
							/>
						</div>

						{uploading && uploadProgress !== null && (
							<div>
								<div className="flex justify-between text-xs text-[#1A1A1A]/70 mb-1">
									<span>Uploading PDF...</span>
									<span>{uploadProgress}%</span>
								</div>
								<div className="h-2 w-full rounded-full bg-[#EDEDED] overflow-hidden">
									<div
										className="h-full bg-[#1A1A1A] transition-all duration-150"
										style={{ width: `${uploadProgress}%` }}
									/>
								</div>
							</div>
						)}

						{loadingResumes ? (
							<p className="text-sm text-[#1A1A1A]/60">Loading your resumes...</p>
						) : resumes.length > 0 ? (
							<select
								id="resume-select"
								value={selectedResumeId}
								onChange={(e) => setSelectedResumeId(Number(e.target.value))}
								className="w-full h-11 px-3 rounded-[12px] bg-[#EDEDED] text-sm outline-none focus:ring-2 focus:ring-[#1A1A1A]"
							>
								{resumes.map((r) => (
									<option key={r.id} value={r.id}>
										{r.originalFilename} ({new Date(r.uploadedAt).toLocaleDateString()})
									</option>
								))}
							</select>
						) : (
							<p className="text-sm text-[#1A1A1A]/60">
								No resume uploaded yet. Click &ldquo;+ Upload new PDF&rdquo; above to attach one.
							</p>
						)}

						<div>
							<label htmlFor="cover-letter" className="text-sm font-semibold">
								Cover letter <span className="font-normal text-[#1A1A1A]/60">(optional)</span>
							</label>
							<textarea
								id="cover-letter"
								rows={4}
								maxLength={10000}
								value={coverLetter}
								onChange={(e) => setCoverLetter(e.target.value)}
								placeholder="Briefly explain why you're a great fit for this role..."
								className="mt-1 w-full p-3 rounded-[12px] bg-[#EDEDED] text-sm outline-none focus:ring-2 focus:ring-[#1A1A1A]"
							/>
						</div>

						{error && <p className="text-sm text-red-600">{error}</p>}

						<div className="flex items-center gap-3">
							<button
								type="submit"
								disabled={submitting || uploading || selectedResumeId === ""}
								className="flex-1 h-11 rounded-[14px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
							>
								{submitting ? "Submitting..." : "Submit application"}
							</button>
							<button
								type="button"
								onClick={() => setApplying(false)}
								className="h-11 px-4 rounded-[14px] bg-[#EDEDED] text-sm font-medium text-[#1A1A1A] hover:bg-[#D9D9D9] cursor-pointer"
							>
								Cancel
							</button>
						</div>
					</form>
				)}
			</div>
		</div>,
		document.body
	);
}