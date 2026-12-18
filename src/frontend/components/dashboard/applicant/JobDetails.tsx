"use client"
import { useEffect, useState } from "react";
import Avatar from "@/components/ui/Avatar";
import Button, { buttonStyles } from "@/components/ui/Button";
import FeedbackMessage from "@/components/ui/FeedbackMessage";
import FileUploadButton from "@/components/ui/FileUploadButton";
import Modal from "@/components/ui/Modal";
import ProgressBar from "@/components/ui/ProgressBar";
import Select from "@/components/ui/Select";
import Textarea from "@/components/ui/Textarea";
import JobTags from "@/components/dashboard/JobTags";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Badge from "@/components/ui/Badge";
import { submitApplication } from "@/utils/applications";
import {
	formatPostedDate,
	formatSalary,
	getJobSkills,
	type Job,
	type JobSkill,
} from "@/utils/jobs";
import { getResumes, uploadResume, type Resume } from "@/utils/resume";

export default function JobDetails({ job, onClose }: { job: Job; onClose: () => void }) {
	const router = useRouter();
	const [skillsError, setSkillsError] = useState("");
	const [skills, setSkills] = useState<JobSkill[]>([]);
	const [applying, setApplying] = useState(false);
	const [resumes, setResumes] = useState<Resume[]>([]);
	const [loadingResumes, setLoadingResumes] = useState(false);
	const [selectedResumeId, setSelectedResumeId] = useState<number | "">("");
	const [coverLetter, setCoverLetter] = useState("");
	const [uploadProgress, setUploadProgress] = useState<number | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [submitted, setSubmitted] = useState(false);
	const [error, setError] = useState("");

	useEffect(() => {
		let cancelled = false;
		getJobSkills(job.id)
			.then((data) => { if (!cancelled) setSkills(data); })
			.catch((err: unknown) => {
				if (!cancelled) setSkillsError(err instanceof Error ? err.message : "Could not load job skills.");
			});
		return () => { cancelled = true; };
	}, [job.id]);

	async function openApplyForm() {
		setApplying(true);
		setError("");
		setLoadingResumes(true);
		setSelectedResumeId("");
		setResumes([]);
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

	async function handleUploadResume(file: File) {
		setUploadProgress(0);
		setError("");
		try {
			const created = await uploadResume(file, setUploadProgress);
			setResumes((prev) => [created, ...prev]);
			setSelectedResumeId(created.id);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not upload resume.");
		} finally {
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

	return (
		<Modal title={job.title} locked={submitting || uploadProgress !== null} onClose={onClose}>
			<div className="flex items-center gap-2 text-primary-dark/70">
				{job.createdBy && (
					<Avatar userId={job.createdBy} initials="HR" alt="Hiring team avatar" size="xs" />
				)}
				<p>
					{[job.location, formatPostedDate(job)].filter(Boolean).join(" · ")}
				</p>
			</div>

			<JobTags job={job} className="mt-4" />

			<p className="mt-4 text-sm">
				<span className="font-semibold">Salary:</span> {formatSalary(job.salaryMin, job.salaryMax)}
				<span className="mx-3">·</span>
				<span className="font-semibold">Deadline:</span>{" "}
				{job.deadline ? new Date(job.deadline).toLocaleDateString() : "No deadline"}
			</p>

			<FeedbackMessage>{skillsError}</FeedbackMessage>
			{skills.length > 0 && (
				<div className="mt-5">
					<h3 className="text-sm font-semibold">Skills</h3>
					<div className="flex flex-wrap gap-2 mt-2">
						{skills.map((item) => (
							<Badge key={item.skillId}>{item.skill.name}</Badge>
						))}
					</div>
				</div>
			)}

			<h3 className="mt-6 text-lg font-semibold">Description</h3>
			<p className="mt-1 text-sm whitespace-pre-line">{job.description ?? "No description provided."}</p>

			{submitted ? (
				<div className="mt-8 rounded-[16px] bg-primary-light p-5 text-sm">
					<p className="font-semibold text-primary-dark">Application submitted!</p>
					<p className="mt-1 text-primary-dark/70">
						Your resume has been sent for review and AI evaluation.
					</p>
					<Link
						href="/dashboard/myapplications"
						onClick={onClose}
						className={`mt-4 ${buttonStyles("primary", "xs")}`}
					>
						View my applications
					</Link>
				</div>
			) : !applying ? (
				<Button type="button" onClick={openApplyForm} className="mt-8 w-full">
					Apply
				</Button>
			) : (
				<form onSubmit={handleApplySubmit} className="mt-8 space-y-4 border-t border-primary/20 pt-6">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<label htmlFor="resume-select" className="text-sm font-semibold">
							Select PDF Resume
						</label>
						<FileUploadButton
							accept="application/pdf"
							variant="secondary"
							uploading={uploadProgress !== null}
							disabled={loadingResumes || submitting}
							onFile={handleUploadResume}
						>
							+ Upload new PDF
						</FileUploadButton>
					</div>

					{uploadProgress !== null && <ProgressBar label="Uploading PDF..." value={uploadProgress} />}

					{loadingResumes ? (
						<p className="text-sm text-primary-dark/75">Loading your resumes...</p>
					) : resumes.length > 0 ? (
						<Select
							id="resume-select"
							value={selectedResumeId}
							onChange={(e) => setSelectedResumeId(Number(e.target.value))}
							options={resumes.map((resume) => ({
								value: resume.id,
								label: `${resume.originalFilename} (${new Date(resume.uploadedAt).toLocaleDateString()})`,
							}))}
						/>
					) : (
						<p className="text-sm text-primary-dark/75">
							No resume uploaded yet. Click &ldquo;+ Upload new PDF&rdquo; above to attach one.
						</p>
					)}

					<Textarea
						compact
						label={<>Cover letter <span className="font-normal text-primary-dark/75">(optional)</span></>}
						id="cover-letter"
						rows={4}
						maxLength={10000}
						value={coverLetter}
						onChange={(e) => setCoverLetter(e.target.value)}
						placeholder="Briefly explain why you're a great fit for this role..."
					/>

					<FeedbackMessage>{error}</FeedbackMessage>

					<div className="flex items-center gap-3">
						<Button
							type="submit"
							size="md"
							disabled={submitting || loadingResumes || uploadProgress !== null || selectedResumeId === ""}
							className="flex-1"
						>
							{submitting ? "Submitting..." : "Submit application"}
						</Button>
						<Button type="button" size="md" variant="secondary" onClick={() => setApplying(false)}>
							Cancel
						</Button>
					</div>
				</form>
			)}
		</Modal>
	);
}
