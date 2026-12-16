"use client"
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
	deleteResume,
	downloadResume,
	fetchResumePdf,
	getResumes,
	uploadResume,
	validateResumeFile,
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
	const inputRef = useRef<HTMLInputElement>(null);
	const [resume, setResume] = useState<Resume | null>(initialResume);
	const [busy, setBusy] = useState(false);
	const [uploadProgress, setUploadProgress] = useState<number | null>(null);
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

	useEffect(() => {
		if (!deleteOpen) return;
		function handleKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape" && !deleteBusy) closeDeleteModal();
		}
		document.addEventListener("keydown", handleKeyDown);
		return () => document.removeEventListener("keydown", handleKeyDown);
	}, [closeDeleteModal, deleteBusy, deleteOpen]);

	useEffect(() => {
		if (!previewOpen) return;
		function handleKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") closePreview();
		}
		document.addEventListener("keydown", handleKeyDown);
		return () => document.removeEventListener("keydown", handleKeyDown);
	}, [closePreview, previewOpen]);

	async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file) return;

		const validationError = validateResumeFile(file);
		if (validationError) {
			setError(validationError);
			return;
		}

		setBusy(true);
		setUploadProgress(0);
		setError("");
		try {
			await uploadResume(file, setUploadProgress);
			await load();
			router.refresh();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Upload failed.");
		} finally {
			setBusy(false);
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

	const uploadedDate = resume
		? new Date(resume.uploadedAt).toLocaleDateString("en-GB", {
			day: "2-digit",
			month: "short",
			year: "numeric",
			timeZone: "UTC",
		})
		: "";

	return (
		<section className="p-6 rounded-[20px] border border-[#D9D9D9]">
			<div className="flex items-center justify-between mb-4">
				<h2 className="text-xl font-semibold">Resume</h2>
				<button
					type="button"
					onClick={() => inputRef.current?.click()}
					disabled={busy || deleteBusy}
					className="h-6 px-4 rounded-[10px] bg-[#1A1A1A] text-white text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
				>
					{busy ? "Uploading..." : resume ? "Replace" : "Upload"}
				</button>
				<input ref={inputRef} type="file" accept="application/pdf" onChange={onFile} disabled={busy || deleteBusy} className="hidden" />
			</div>

			{resume ? (
				<div className="flex flex-col items-start gap-2">
					<p className="max-w-full truncate font-semibold text-[#1A1A1A]">
						{resume.originalFilename}
					</p>
					<p className="text-sm text-[#1A1A1A]/60">
						Uploaded {uploadedDate}
					</p>
					<div className="flex flex-wrap items-center gap-3">
						<button
							type="button"
							onClick={onViewPdf}
							disabled={busy || deleteBusy}
							className="h-9 cursor-pointer rounded-[10px] bg-[#EDEDED] px-4 text-sm font-medium text-[#1A1A1A] hover:bg-[#DEDEDE] disabled:cursor-not-allowed disabled:opacity-50"
						>
							View PDF
						</button>
						<button
							type="button"
							onClick={onDownload}
							disabled={busy || deleteBusy || downloading}
							className="h-9 cursor-pointer rounded-[10px] bg-[#1A1A1A] px-4 text-sm font-medium text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
						>
							{downloading ? "Downloading..." : "Download"}
						</button>
					</div>
					<button
						type="button"
						onClick={openDeleteModal}
						disabled={busy || deleteBusy}
						className="text-sm text-red-600 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
					>
						Delete
					</button>
				</div>
			) : (
				<p className="text-sm text-[#1A1A1A]/60">No resume yet. Upload a PDF.</p>
			)}

			{busy && uploadProgress !== null && (
				<div className="mb-3">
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

			{error && <p className="mt-3 text-sm text-red-600">{error}</p>}

			{deleteOpen && (
				<div
					role="presentation"
					onMouseDown={(event) => {
						if (event.target === event.currentTarget && !deleteBusy) closeDeleteModal();
					}}
					className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
				>
					<section
						role="dialog"
						aria-modal="true"
						aria-labelledby="delete-resume-title"
						className="w-full max-w-md space-y-4 rounded-[24px] bg-white p-6"
					>
						<div>
							<h2 id="delete-resume-title" className="text-xl font-bold text-[#1A1A1A]">
								Delete resume?
							</h2>
							<p className="mt-2 text-sm text-[#1A1A1A]/70">
								This permanently removes the PDF and removes it from any active applications. This action cannot be undone.
							</p>
						</div>
						{deleteError && <p role="alert" className="text-sm text-red-600">{deleteError}</p>}
						<div className="flex justify-end gap-3">
							<button
								type="button"
								onClick={closeDeleteModal}
								disabled={deleteBusy}
								className="h-10 cursor-pointer rounded-[12px] bg-[#EDEDED] px-4 text-sm font-medium hover:bg-[#DEDEDE] disabled:opacity-50"
							>
								Cancel
							</button>
							<button
								type="button"
								onClick={onDelete}
								disabled={deleteBusy}
								className="h-10 cursor-pointer rounded-[12px] bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
							>
								{deleteBusy ? "Deleting..." : "Delete resume"}
							</button>
						</div>
					</section>
				</div>
			)}

			{previewOpen && (
				<div
					role="presentation"
					onMouseDown={(event) => {
						if (event.target === event.currentTarget) closePreview();
					}}
					className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
				>
					<section
						role="dialog"
						aria-modal="true"
						aria-labelledby="resume-preview-title"
						className="flex max-h-[90vh] w-full max-w-4xl flex-col gap-4 rounded-[24px] bg-white p-6"
					>
						<div className="flex items-center justify-between gap-4">
							<h2 id="resume-preview-title" className="truncate text-lg font-bold text-[#1A1A1A]">
								{resume?.originalFilename ?? "Resume preview"}
							</h2>
							<div className="flex shrink-0 items-center gap-2">
								{previewUrl && (
									<>
										<a
											href={previewUrl}
											target="_blank"
											rel="noopener noreferrer"
											className="rounded-[10px] bg-[#EDEDED] px-3 py-2 text-sm font-medium text-[#1A1A1A] hover:bg-[#DEDEDE]"
										>
											Open in new tab
										</a>
										<a
											href={previewUrl}
											download={resume?.originalFilename ?? "resume.pdf"}
											className="rounded-[10px] bg-[#1A1A1A] px-3 py-2 text-sm font-medium text-white hover:bg-black"
										>
											Download
										</a>
									</>
								)}
								<button
									type="button"
									onClick={closePreview}
									aria-label="Close PDF preview"
									className="cursor-pointer rounded-[10px] bg-[#EDEDED] px-3 py-2 text-sm font-medium hover:bg-[#DEDEDE]"
								>
									Close
								</button>
							</div>
						</div>
						{previewLoading ? (
							<p role="status" className="py-12 text-center text-sm text-[#1A1A1A]/60">
								Loading PDF preview...
							</p>
						) : previewError ? (
							<p role="alert" className="py-12 text-center text-sm text-red-600">{previewError}</p>
						) : previewUrl ? (
							<iframe
								title={`${resume?.originalFilename ?? "Resume"} preview`}
								src={previewUrl}
								className="h-[70vh] w-full rounded-[12px] border border-[#E5E5E5]"
							/>
						) : null}
					</section>
				</div>
			)}
		</section>
	);
}