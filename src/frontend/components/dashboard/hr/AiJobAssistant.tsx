"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { authFetch } from "@/utils/auth";
import type { EmploymentType, Job } from "@/utils/jobs";

export type JobDraftFieldsPayload = {
	title: string | null;
	location: string | null;
	employmentType: EmploymentType | null;
	workArrangement: NonNullable<Job["workArrangement"]> | null;
	salaryMin: number | null;
	salaryMax: number | null;
	deadline: string | null;
	skills: { name: string; isRequired: boolean }[] | null;
};

type Props = {
	heading: string;
	onCloseModal: () => void;
	currentJob: Record<string, string | string[]>;
	availableSkills: string[];
	disabled?: boolean;
	onApplyFields: (fields: JobDraftFieldsPayload) => Promise<string[]>;
	onDescriptionChunk: (token: string, isFirst: boolean) => void;
	onPromptWindowChange?: (open: boolean) => void;
	onBusyChange?: (busy: boolean) => void;
};

const PROMPT_LIMIT = 2800;

function parseFrame(frame: string): Record<string, unknown> | null {
	const data = frame
		.split(/\r\n|\r|\n/)
		.filter((line) => line.startsWith("data:"))
		.map((line) => line.slice(5).replace(/^ /, ""))
		.join("\n");
	if (!data || data === "[DONE]") return null;

	let parsed: unknown;
	try {
		parsed = JSON.parse(data);
	} catch {
		throw new Error("The AI service returned an invalid stream response.");
	}
	if (!parsed || typeof parsed !== "object") {
		throw new Error("The AI service returned an invalid stream response.");
	}
	const record = parsed as Record<string, unknown>;
	if ("error" in record) {
		throw new Error(
			typeof record.message === "string" && record.message.trim()
				? record.message
				: "AI generation failed. Please try again.",
		);
	}
	return record;
}

export default function AiJobAssistant({
	heading,
	onCloseModal,
	currentJob,
	availableSkills,
	disabled = false,
	onApplyFields,
	onDescriptionChunk,
	onPromptWindowChange,
	onBusyChange,
}: Props) {
	const [promptOpen, setPromptOpen] = useState(false);
	const [prompt, setPrompt] = useState("");
	const [phase, setPhase] = useState<"idle" | "extracting" | "streaming">("idle");
	const [stopped, setStopped] = useState(false);
	const [summary, setSummary] = useState<string | null>(null);
	const [error, setError] = useState<{ message: string; retryAfter?: string } | null>(null);
	const controllerRef = useRef<AbortController | null>(null);
	const inputRef = useRef<HTMLTextAreaElement | null>(null);
	const busy = phase !== "idle";

	useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
	useEffect(() => { onPromptWindowChange?.(promptOpen); }, [promptOpen, onPromptWindowChange]);
	useEffect(() => {
		const controller = controllerRef;
		return () => controller.current?.abort();
	}, []);

	useEffect(() => {
		if (!promptOpen) return;
		inputRef.current?.focus();
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.preventDefault();
				e.stopPropagation();
				setPromptOpen(false);
			}
		};
		document.addEventListener("keydown", onKeyDown, true);
		return () => document.removeEventListener("keydown", onKeyDown, true);
	}, [promptOpen]);

	async function runAssistant() {
		const instructions = prompt.trim();
		if (!instructions || busy || disabled) return;

		setPromptOpen(false);
		const controller = new AbortController();
		controllerRef.current = controller;
		setPhase("extracting");
		setStopped(false);
		setError(null);
		setSummary(null);

		const filled: string[] = [];
		let aiNote: string | null = null;
		let descriptionStarted = false;
		let applyPromise: Promise<void> | null = null;

		const handleFrame = (frame: string) => {
			const event = parseFrame(frame);
			if (!event) return;
			if (event.type === "fields" && event.fields && typeof event.fields === "object") {
				aiNote = typeof event.note === "string" && event.note.trim() ? event.note.trim() : null;
				applyPromise = onApplyFields(event.fields as JobDraftFieldsPayload).then((labels) => {
					filled.push(...labels);
				});
				if (event.shouldGenerateDescription) setPhase("streaming");
			} else if (event.type === "description_token" && typeof event.token === "string") {
				const isFirst = !descriptionStarted;
				descriptionStarted = true;
				setPhase("streaming");
				onDescriptionChunk(event.token, isFirst);
			}
		};

		try {
			const response = await authFetch("/api/ats/ai/job-draft/stream", {
				method: "POST",
				headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
				body: JSON.stringify({ prompt: instructions, currentJob, availableSkills }),
				signal: controller.signal,
			});

			if (!response.ok) {
				const body = (await response.json().catch(() => null)) as { message?: string } | null;
				if (response.status === 429) {
					setError({
						message: body?.message ?? "AI request limit reached. Try again later.",
						retryAfter: response.headers.get("Retry-After") ?? undefined,
					});
					return;
				}
				throw new Error(body?.message ?? `AI request failed (${response.status}).`);
			}
			if (!response.headers.get("content-type")?.includes("text/event-stream") || !response.body) {
				throw new Error("The AI service did not return a readable stream.");
			}

			const reader = response.body.getReader();
			const decoder = new TextDecoder();
			let buffer = "";
			try {
				while (!controller.signal.aborted) {
					const { value, done } = await reader.read();
					if (value) buffer += decoder.decode(value, { stream: !done });
					if (done) buffer += decoder.decode();

					let sep = /\r\n\r\n|\n\n|\r\r/.exec(buffer);
					while (sep?.index !== undefined) {
						handleFrame(buffer.slice(0, sep.index));
						buffer = buffer.slice(sep.index + sep[0].length);
						sep = /\r\n\r\n|\n\n|\r\r/.exec(buffer);
					}
					if (done) break;
				}
				if (controller.signal.aborted) setStopped(true);
				else if (buffer.trim()) handleFrame(buffer);
			} finally {
				await reader.cancel().catch(() => undefined);
			}

			if (applyPromise) await applyPromise;
			if (!controller.signal.aborted) {
				if (descriptionStarted) filled.push("Description");
				if (filled.length > 0) {
					setSummary(`Filled: ${filled.join(", ")}.${aiNote ? ` ${aiNote}` : " Review or complete any remaining fields."}`);
				} else {
					setSummary(aiNote ?? "Not enough detail to fill fields automatically.");
				}
			}
		} catch (caught) {
			if (controller.signal.aborted) setStopped(true);
			else setError({ message: caught instanceof Error ? caught.message : "Could not generate job details." });
		} finally {
			if (controllerRef.current === controller) controllerRef.current = null;
			setPhase("idle");
		}
	}

	return (
		<div className="space-y-2.5">
			<div className="flex flex-wrap items-center justify-between gap-2.5">
				<h2 className="text-xl sm:text-2xl font-bold text-[#1A1A1A]">{heading}</h2>
				<div className="flex shrink-0 items-center gap-2">
					{busy ? (
						<div className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-[#DEDEDE] bg-[#FAFAFA] px-3 shadow-sm">
							<span role="status" className="text-xs font-medium text-[#1A1A1A]/75">
								{phase === "extracting" ? "Extracting…" : "Streaming…"}
							</span>
							<button
								type="button"
								onClick={() => controllerRef.current?.abort()}
								className="cursor-pointer rounded-[8px] bg-[#1A1A1A] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-black"
							>
								Stop
							</button>
						</div>
					) : (
						<button
							type="button"
							disabled={disabled}
							onClick={() => { setError(null); setPromptOpen(true); }}
							className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#DEDEDE] bg-white px-3.5 text-xs font-semibold text-[#1A1A1A] shadow-sm transition hover:bg-[#F5F5F5] hover:shadow disabled:cursor-not-allowed disabled:opacity-50"
						>
							<span>✦</span>
							<span>AI Assistant</span>
						</button>
					)}

					<button
						type="button"
						disabled={disabled}
						onClick={onCloseModal}
						aria-label="Close"
						className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#EDEDED] hover:bg-[#D9D9D9] disabled:opacity-50"
					>
						✕
					</button>
				</div>
			</div>

			{stopped && (
				<p role="status" className="text-xs text-[#1A1A1A]/65">
					Generation stopped. Any filled fields and partial description were kept.
				</p>
			)}

			{summary && !error && (
				<div role="status" className="flex items-start justify-between gap-2 rounded-[12px] border border-[#EAEAEA] bg-[#FAFAFA] px-3 py-2 text-xs text-[#1A1A1A]/80">
					<span>{summary}</span>
					<button
						type="button"
						onClick={() => setSummary(null)}
						aria-label="Dismiss AI summary"
						className="cursor-pointer text-[#1A1A1A]/50 hover:text-[#1A1A1A]"
					>
						✕
					</button>
				</div>
			)}

			{error && (
				<div role="alert" className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
					<p className="font-semibold">{error.retryAfter ? "AI rate limit reached" : "AI assistant failed"}</p>
					<p className="mt-0.5">{error.message}</p>
					{error.retryAfter && <p className="mt-0.5 text-[11px]">Try again in {error.retryAfter} seconds.</p>}
				</div>
			)}

			{promptOpen &&
				createPortal(
					<div
						onClick={() => setPromptOpen(false)}
						className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
					>
						<div
							role="dialog"
							aria-modal="true"
							aria-labelledby="ai-job-assistant-title"
							onClick={(e) => e.stopPropagation()}
							className="relative w-full max-w-md rounded-[22px] border border-[#EAEAEA] bg-white p-5 shadow-xl"
						>
							<button
								type="button"
								onClick={() => setPromptOpen(false)}
								aria-label="Close AI Assistant"
								className="absolute right-3.5 top-3.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#EDEDED] text-xs text-[#1A1A1A] hover:bg-[#DFDFDF]"
							>
								✕
							</button>

							<h3 id="ai-job-assistant-title" className="pr-8 text-base font-bold text-[#1A1A1A]">
								AI Assistant
							</h3>
							<p className="mt-1 text-xs text-[#1A1A1A]/60">
								Describe the role or edits you want. Matching fields will be filled or updated; anything unspecified stays untouched.
							</p>

							<textarea
								ref={inputRef}
								id="ai-job-prompt"
								aria-label="Prompt for AI job assistant"
								rows={4}
								maxLength={PROMPT_LIMIT}
								value={prompt}
								onChange={(e) => setPrompt(e.target.value)}
								onKeyDown={(e) => {
									if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
										e.preventDefault();
										void runAssistant();
									}
								}}
								placeholder="e.g. Full Stack Intern in Casablanca, hybrid, 2500-3500 MAD, Java & React, deadline Jan 2..."
								className="mt-3 w-full rounded-[12px] border border-[#DEDEDE] bg-white p-3 text-sm outline-none focus:border-[#1A1A1A]"
							/>

							<div className="mt-3 flex items-center justify-between gap-3">
								<span className="text-[11px] text-[#1A1A1A]/50">
									{prompt.length}/{PROMPT_LIMIT} · Ctrl+Enter
								</span>
								<div className="flex items-center gap-2">
									<button
										type="button"
										onClick={() => setPromptOpen(false)}
										className="h-9 cursor-pointer rounded-[10px] bg-[#EDEDED] px-3.5 text-xs font-semibold text-[#1A1A1A] hover:bg-[#DFDFDF]"
									>
										Cancel
									</button>
									<button
										type="button"
										disabled={!prompt.trim()}
										onClick={() => void runAssistant()}
										className="h-9 cursor-pointer rounded-[10px] bg-[#1A1A1A] px-4 text-xs font-semibold text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-40"
									>
										Generate
									</button>
								</div>
							</div>
						</div>
					</div>,
					document.body,
				)}
		</div>
	);
}
