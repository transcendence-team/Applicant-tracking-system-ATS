"use client"
import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getResumes, uploadResume, downloadResume, validateResumeFile, type Resume } from "@/utils/resume";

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

	const load = useCallback(async () => {
		try {
			const list = await getResumes();
			const latest = [...list].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))[0];
			setResume(latest ?? null);
		} catch {
			setError("Could not load your resume.");
		}
	}, []);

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
		if (!resume) return;
		try {
			await downloadResume(resume);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Download failed.");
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
					disabled={busy}
					className="h-6 px-4 rounded-[10px] bg-[#1A1A1A] text-white text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
				>
					{busy ? "Uploading..." : resume ? "Replace" : "Upload"}
				</button>
				<input ref={inputRef} type="file" accept="application/pdf" onChange={onFile} className="hidden" />
			</div>

			{resume ? (
				<div className="flex flex-col items-start gap-2">
					<button
					className="max-w-full h-[52px] px-5 rounded-[14px] bg-[#1A1A1A] text-white font-semibold truncate cursor-pointer hover:bg-black"
					type="button" onClick={onDownload}>
						{resume.originalFilename}
					</button>
					<p className="text-sm text-[#1A1A1A]/60">
						Uploaded {uploadedDate}
					</p>
					{/*DELETE endpoint*/}
					<button type="button" disabled title="Not available yet"
                    className="text-sm text-red-600 disabled:opacity-40 disabled:cursor-not-allowed">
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
		</section>
	);
}