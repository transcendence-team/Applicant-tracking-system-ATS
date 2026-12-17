"use client";

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { authFetch } from "@/utils/auth";
import type { EmploymentType, Job } from "@/utils/jobs";

export type JobDraftSuggestedSkill = {
	name: string;
	isRequired: boolean;
};

export type JobDraftFieldsPayload = {
	title: string | null;
	location: string | null;
	employmentType: EmploymentType | null;
	workArrangement: NonNullable<Job["workArrangement"]> | null;
	salaryMin: number | null;
	salaryMax: number | null;
	deadline: string | null;
	skills: JobDraftSuggestedSkill[] | null;
};

export type CurrentJobContext = {
	title: string;
	description: string;
	location: string;
	employmentType: string;
	workArrangement: string;
	salaryMin: string;
	salaryMax: string;
	deadline: string;
	skills: string[];
};

type Props = {
	currentJob: CurrentJobContext;
	availableSkills: string[];
	disabled?: boolean;
	onApplyFields: (fields: JobDraftFieldsPayload) => Promise<string[]>;
	onDescriptionChunk: (token: string, isFirst: boolean) => void;
	onPromptWindowChange?: (open: boolean) => void;
	onBusyChange?: (busy: boolean) => void;
};

type StreamError = {
	message: string;
	retryAfter?: string;
};

type StreamPhase = "idle" | "extracting" | "streaming";

type ParsedFrame =
	| { kind: "ignore" }
	| { kind: "error"; message: string }
	| {
			kind: "fields";
			fields: JobDraftFieldsPayload;
			shouldGenerateDescription: boolean;
			note: string | null;
	  }
	| { kind: "description_token"; token: string };

const PROMPT_LIMIT = 2800;

function parseStreamFrame(frame: string): ParsedFrame {
	const data = frame
		.split(/\r\n|\r|\n/)
		.filter((line) => line.startsWith("data:"))
		.map((line) => line.slice(5).replace(/^ /, ""))
		.join("\n");
	if (!data || data === "[DONE]") return { kind: "ignore" };

	let payload: unknown;
	try {
		payload = JSON.parse(data);
	} catch {
		throw new Error("The AI service returned an invalid stream response.");
	}

	if (typeof payload !== "object" || payload === null) {
		throw new Error("The AI service returned an invalid stream response.");
	}

	const record = payload as Record<string, unknown>;
	if ("error" in record) {
		return {
			kind: "error",
			message:
				typeof record.message === "string" && record.message.trim()
					? record.message
					: "AI generation failed. Please try again.",
		};
	}

	if (record.type === "fields" && typeof record.fields === "object" && record.fields !== null) {
		return {
			kind: "fields",
			fields: record.fields as JobDraftFieldsPayload,
			shouldGenerateDescription: Boolean(record.shouldGenerateDescription),
			note: typeof record.note === "string" && record.note.trim() ? record.note.trim() : null,
		};
	}

	if (record.type === "description_token" && typeof record.token === "string") {
		return { kind: "description_token", token: record.token };
	}

	return { kind: "ignore" };
}

export default function AiJobAssistant({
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
	const [phase, setPhase] = useState<StreamPhase>("idle");
	const [stopped, setStopped] = useState(false);
	const [summary, setSummary] = useState<string | null>(null);
	const [error, setError] = useState<StreamError | null>(null);
	const controllerRef = useRef<AbortController | null>(null);
	const promptInputRef = useRef<HTMLTextAreaElement | null>(null);

	const busy = phase !== "idle";

	useEffect(() => {
		onBusyChange?.(busy);
	}, [busy, onBusyChange]);

	useEffect(() => {
		onPromptWindowChange?.(promptOpen);
	}, [promptOpen, onPromptWindowChange]);

	useEffect(() => {
		const controller = controllerRef;
		return () => {
			controller.current?.abort();
		};
	}, []);

	useEffect(() => {
		if (!promptOpen) return;
		promptInputRef.current?.focus();
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				setPromptOpen(false);
			}
		}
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

		const filledLabels: string[] = [];
		let aiNote: string | null = null;
		let descriptionStarted = false;
		let pendingSkillsPromise: Promise<void> | null = null;

		try {
			const response = await authFetch("/api/ats/ai/job-draft/stream", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Accept: "text/event-stream",
				},
				body: JSON.stringify({
					prompt: instructions,
					currentJob,
					availableSkills,
				}),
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

			const handleFrame = (frame: string) => {
				const parsed = parseStreamFrame(frame);
				if (parsed.kind === "ignore") return;
				if (parsed.kind === "error") {
					throw new Error(parsed.message);
				}
				if (parsed.kind === "fields") {
					aiNote = parsed.note;
					pendingSkillsPromise = onApplyFields(parsed.fields).then((applied) => {
						filledLabels.push(...applied);
					});
					if (parsed.shouldGenerateDescription) {
						setPhase("streaming");
					}
					return;
				}
				if (parsed.kind === "description_token") {
					const isFirst = !descriptionStarted;
					descriptionStarted = true;
					setPhase("streaming");
					onDescriptionChunk(parsed.token, isFirst);
				}
			};

			try {
				while (!controller.signal.aborted) {
					const { value, done } = await reader.read();
					if (value) buffer += decoder.decode(value, { stream: !done });
					if (done) buffer += decoder.decode();

					let separator = /\r\n\r\n|\n\n|\r\r/.exec(buffer);
					while (separator?.index !== undefined) {
						handleFrame(buffer.slice(0, separator.index));
						buffer = buffer.slice(separator.index + separator[0].length);
						separator = /\r\n\r\n|\n\n|\r\r/.exec(buffer);
					}
					if (done) break;
				}

				if (controller.signal.aborted) {
					setStopped(true);
				} else if (buffer.trim()) {
					handleFrame(buffer);
				}
			} finally {
				await reader.cancel().catch(() => undefined);
			}

			if (pendingSkillsPromise) {
				await pendingSkillsPromise;
			}

			if (!controller.signal.aborted) {
				if (descriptionStarted) {
					filledLabels.push("Description");
				}
				if (filledLabels.length > 0) {
					const base = `Filled: ${filledLabels.join(", ")}.`;
					setSummary(aiNote ? `${base} ${aiNote}` : `${base} Review or complete any remaining fields.`);
				} else if (aiNote) {
					setSummary(aiNote);
				} else {
					setSummary("Not enough detail to fill fields automatically. Add more details to your prompt or fill fields manually.");
				}
			}
		} catch (caught) {
			if (controller.signal.aborted) {
				setStopped(true);
			} else {
				setError({
					message: caught instanceof Error ? caught.message : "Could not generate job details.",
				});
			}
		} finally {
			if (controllerRef.current === controller) controllerRef.current = null;
			setPhase("idle");
		}
	}

	function handlePromptKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
		if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
			event.preventDefault();
			void runAssistant();
		}
	}

	return (
		<div className="mt-2.5 space-y-2">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex flex-wrap items-center gap-2">
					<button
						type="button"
						disabled={disabled || busy}
						onClick={() => {
							setError(null);
							setPromptOpen(true);
						}}
						className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#DEDEDE] bg-[#FAFAFA] px-3.5 text-xs font-semibold text-[#1A1A1A] transition-colors hover:bg-[#F0F0F0] disabled:cursor-not-allowed disabled:opacity-50"
					>
						<svg
							aria-hidden="true"
							viewBox="0 0 20 20"
							fill="currentColor"
							className="h-3.5 w-3.5 text-[#1A1A1A]"
						>
							<path d="M10 2.25a.75.75 0 0 1 .71.51l1.28 3.84 3.84 1.28a.75.75 0 0 1 0 1.42l-3.84 1.28-1.28 3.84a.75.75 0 0 1-1.42 0l-1.28-3.84-3.84-1.28a.75.75 0 0 1 0-1.42l3.84-1.28 1.28-3.84A.75.75 0 0 1 10 2.25Z" />
						</svg>
						<span>AI Assistant</span>
					</button>

					{busy && (
						<>
							<span role="status" className="text-xs font-medium text-[#1A1A1A]/70">
								{phase === "extracting"
									? "Extracting job fields…"
									: "Streaming description…"}
							</span>
							<button
								type="button"
								onClick={() => controllerRef.current?.abort()}
								className="h-8 cursor-pointer rounded-[10px] border border-[#DEDEDE] bg-white px-3 text-xs font-semibold text-[#1A1A1A] hover:bg-[#F0F0F0]"
							>
								Stop
							</button>
						</>
					)}
				</div>

				{!busy && (
					<span className="text-[11px] text-[#1A1A1A]/50">
						Auto-fills job fields &amp; description from a prompt
					</span>
				)}
			</div>

			{stopped && (
				<p role="status" className="text-xs text-[#1A1A1A]/65">
					Generation stopped. Any filled fields and partial description were kept.
				</p>
			)}

			{summary && !error && (
				<div
					role="status"
					className="flex items-start justify-between gap-2 rounded-[12px] border border-[#EAEAEA] bg-[#FAFAFA] px-3 py-2 text-xs text-[#1A1A1A]/80"
				>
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
				<div
					role="alert"
					className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
				>
					<p className="font-semibold">
						{error.retryAfter ? "AI rate limit reached" : "AI assistant failed"}
					</p>
					<p className="mt-0.5">{error.message}</p>
					{error.retryAfter && (
						<p className="mt-0.5 text-[11px]">Try again in {error.retryAfter} seconds.</p>
					)}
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
							onClick={(event) => event.stopPropagation()}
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

							<h3
								id="ai-job-assistant-title"
								className="pr-8 text-base font-bold text-[#1A1A1A]"
							>
								AI Assistant
							</h3>
							<p className="mt-1 text-xs text-[#1A1A1A]/60">
								Describe the role or edits you want. AI will fill or update matching fields and stream the description; unspecified fields stay untouched.
							</p>

							<label htmlFor="ai-job-prompt" className="sr-only">
								Prompt for AI job assistant
							</label>
							<textarea
								ref={promptInputRef}
								id="ai-job-prompt"
								rows={4}
								maxLength={PROMPT_LIMIT}
								value={prompt}
								onChange={(event) => setPrompt(event.target.value)}
								onKeyDown={handlePromptKeyDown}
								placeholder="e.g. Senior Full-Stack Engineer in Casablanca, hybrid, full-time, 25000-35000 MAD, React, Node.js, PostgreSQL, mentoring juniors..."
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
