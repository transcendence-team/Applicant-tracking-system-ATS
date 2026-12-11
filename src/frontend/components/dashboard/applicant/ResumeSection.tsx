"use client"
import { useCallback, useEffect, useRef, useState } from "react";
import { getResumes, uploadResume, downloadResume, type Resume } from "@/utils/resume";

export default function ResumeSection() {
	const inputRef = useRef<HTMLInputElement>(null);
	const [resume, setResume] = useState<Resume | null>(null);
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	const load = useCallback(async () => {
		try {
			const list = await getResumes();
			const latest = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
			setResume(latest ?? null);
		} catch (e) {
			console.error(e);
			setError("Could not load your resume.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file) return;

		setBusy(true);
		setError("");
		try {
			await uploadResume(file);
			await load();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Upload failed.");
		} finally {
			setBusy(false);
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

			{loading ? (
				<p className="text-sm text-[#1A1A1A]/60">Loading...</p>
			) : resume ? (
				<div className="flex flex-col items-start gap-2">
					<button
					className="max-w-full h-[52px] px-5 rounded-[14px] bg-[#1A1A1A] text-white font-semibold truncate cursor-pointer hover:bg-black"
					type="button" onClick={onDownload}>
						{resume.fileName}
					</button>
					<p className="text-sm text-[#1A1A1A]/60">
						Uploaded {new Date(resume.createdAt).toLocaleDateString()}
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

			{error && <p className="mt-3 text-sm text-red-600">{error}</p>}
		</section>
	);
}