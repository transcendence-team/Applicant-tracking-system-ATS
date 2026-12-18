"use client"
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Button, { buttonStyles } from "@/components/ui/Button";
import { formatDate } from "@/utils/formatDate";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import FeedbackMessage from "@/components/ui/FeedbackMessage";
import FileUploadButton from "@/components/ui/FileUploadButton";
import Modal from "@/components/ui/Modal";
import ProgressBar from "@/components/ui/ProgressBar";
import SectionCard from "@/components/ui/SectionCard";
import {
	deleteResume,
	downloadResume,
	fetchResumePdf,
	getResumes,
	uploadResume,
	type Resume,
} from "@/utils/resume";

type ResumeSectionProps = {
	initialResume?: Resume | null;
	initialError?: string;
};

export default function ResumeSection({
	initialResume = null,
	initialError = "",
}: ResumeSectionProps) {
	const router = useRouter();
	const [resume, setResume] = useState<Resume | null>(initialResume);
	const [uploadProgress, setUploadProgress] = useState<number | null>(null);
	const busy = uploadProgress !== null;
	const [error, setError] = useState(initialError);
	const [deleteOpen, setDeleteOpen] = useState(false);
	const [deleteBusy, setDeleteBusy] = useState(false);
	const [deleteError, setDeleteError] = useState("");
	const [downloading, setDownloading] = useState(false);
	const [previewOpen, setPreviewOpen] = useState(false);
	const [previewLoading, setPreviewLoading] = useState(false);
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const [previewError, setPreviewError] = useState("");
	const previewRequestId = useRef(0);

	const openDeleteModal = useCallback(() => {
		setDeleteError("");
		setDeleteOpen(true);
	}, []);

	const closeDeleteModal = useCallback(() => {
		setDeleteOpen(false);
		setDeleteError("");
	}, []);

	const closePreview = useCallback(() => {
		previewRequestId.current += 1;
		setPreviewOpen(false);
		setPreviewLoading(false);
		setPreviewUrl(null);
	}, []);

	const load = useCallback(async () => {
		try {
			const list = await getResumes();
			const latest = [...list].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))[0];
			setResume(latest ?? null);
			setError("");
		} catch {
			setError("Could not load your resume.");
		}
	}, []);

	useEffect(() => {
		if (!previewUrl) return;
		return () => URL.revokeObjectURL(previewUrl);
	}, [previewUrl]);

	useEffect(() => () => {
		previewRequestId.current += 1;
	}, []);

	async function onFile(file: File) {
		setUploadProgress(0);
		setError("");
		try {
			await uploadResume(file, setUploadProgress);
			await load();
			router.refresh();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Upload failed.");
		} finally {
			setUploadProgress(null);
		}
	}

	async function onDownload() {
		if (!resume || downloading) return;
		setDownloading(true);
		setError("");
		try {
			await downloadResume(resume);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Download failed.");
		} finally {
			setDownloading(false);
		}
	}

	async function onViewPdf() {
		if (!resume) return;
		const requestId = ++previewRequestId.current;
		setPreviewOpen(true);
		setPreviewLoading(true);
		setPreviewUrl(null);
		setPreviewError("");
		try {
			const blob = await fetchResumePdf(resume.id);
			if (previewRequestId.current === requestId) {
				setPreviewUrl(URL.createObjectURL(blob));
			}
		} catch (err) {
			if (previewRequestId.current === requestId) {
				setPreviewError(err instanceof Error ? err.message : "Could not load PDF preview.");
			}
		} finally {
			if (previewRequestId.current === requestId) setPreviewLoading(false);
		}
	}

	async function onDelete() {
		if (!resume) return;
		setDeleteBusy(true);
		setDeleteError("");
		try {
			await deleteResume(resume.id);
			closeDeleteModal();
			setResume(null);
			await load();
			router.refresh();
		} catch (err) {
			setDeleteError(err instanceof Error ? err.message : "Could not delete resume.");
		} finally {
			setDeleteBusy(false);
		}
	}

	return (
		<SectionCard
			title="Resume"
			action={
				<FileUploadButton accept="application/pdf" disabled={deleteBusy} uploading={busy} onFile={onFile}>
					{resume ? "Replace" : "Upload"}
				</FileUploadButton>
			}
		>
			{resume ? (
				<div className="flex flex-col items-start gap-2">
					<p className="max-w-full truncate font-semibold text-primary-dark">{resume.originalFilename}</p>
					<p className="text-sm text-primary-dark/70">Uploaded <time dateTime={resume.uploadedAt}>{formatDate(resume.uploadedAt)}</time></p>
					<div className="flex flex-wrap items-center gap-3">
						<Button type="button" size="sm" variant="secondary" onClick={onViewPdf} disabled={busy || deleteBusy}>
							View PDF
						</Button>
						<Button type="button" size="sm" onClick={onDownload} disabled={busy || deleteBusy || downloading}>
							{downloading ? "Downloading..." : "Download"}
						</Button>
					</div>
					<Button type="button" variant="dangerLink" onClick={openDeleteModal} disabled={busy || deleteBusy}>
						Delete
					</Button>
				</div>
			) : (
				<p className="text-sm text-primary-dark/70">No resume yet. Upload a PDF.</p>
			)}

			{uploadProgress !== null && (
				<ProgressBar className="mb-3" label="Uploading PDF..." value={uploadProgress} />
			)}
			<FeedbackMessage className="mt-3">{error}</FeedbackMessage>

			{deleteOpen && (
				<ConfirmDialog
					title="Delete resume?"
					description="This permanently removes the PDF and removes it from any active applications. This action cannot be undone."
					confirmLabel="Delete resume"
					busyLabel="Deleting..."
					busy={deleteBusy}
					error={deleteError}
					onConfirm={onDelete}
					onClose={closeDeleteModal}
				/>
			)}

			{previewOpen && (
				<Modal variant="wide" title={resume?.originalFilename ?? "Resume preview"} onClose={closePreview}>
					{previewLoading ? (
						<FeedbackMessage kind="info" className="py-12 text-center">Loading PDF preview...</FeedbackMessage>
					) : previewError ? (
						<FeedbackMessage className="py-12 text-center">{previewError}</FeedbackMessage>
					) : previewUrl ? (
						<>
							<div className="my-4 flex flex-wrap gap-2">
								<a
									href={previewUrl}
									target="_blank"
									rel="noopener noreferrer"
									className={buttonStyles("secondary", "sm")}
								>
									Open in new tab
								</a>
								<a
									href={previewUrl}
									download={resume?.originalFilename ?? "resume.pdf"}
									className={buttonStyles("primary", "sm")}
								>
									Download
								</a>
							</div>
							<iframe
								title={`${resume?.originalFilename ?? "Resume"} preview`}
								src={previewUrl}
								className="h-[65dvh] w-full rounded-xl border border-primary/20"
							/>
						</>
					) : null}
				</Modal>
			)}
		</SectionCard>
	);
}
