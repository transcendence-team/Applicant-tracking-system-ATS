"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import FeedbackMessage from "@/components/ui/FeedbackMessage";
import Textarea from "@/components/ui/Textarea";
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
	currentJob: Record<string, string | string[]>;
	availableSkills: string[];
	disabled?: boolean;
	onApplyFields: (fields: JobDraftFieldsPayload) => Promise<string[]>;
	onDescriptionChunk: (token: string, isFirst: boolean) => void;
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
	currentJob,
	availableSkills,
	disabled = false,
	onApplyFields,
	onDescriptionChunk,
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
	useEffect(() => {
		const controller = controllerRef;
		return () => controller.current?.abort();
	}, []);

	useEffect(() => {
		if (promptOpen) inputRef.current?.focus();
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
		<div className={`mt-3 space-y-2.5 ${busy ? "sticky top-0 z-10 bg-white py-2" : ""}`}>
			{busy ? (
				<div className="flex items-center gap-2">
					<FeedbackMessage kind="info">
						{phase === "extracting" ? "Extracting…" : "Streaming…"}
					</FeedbackMessage>
					<Button type="button" size="xs" onClick={() => controllerRef.current?.abort()}>Stop</Button>
				</div>
			) : (
				<Button type="button" size="sm" variant="secondary" disabled={disabled}
					onClick={() => { setError(null); setPromptOpen(true); }}>
					✦ AI Assistant
				</Button>
			)}
			{stopped && (
				<FeedbackMessage kind="info">Generation stopped. Any filled fields and partial description were kept.</FeedbackMessage>
			)}
			{summary && !error && (
				<FeedbackMessage kind="info" onDismiss={() => setSummary(null)}>{summary}</FeedbackMessage>
			)}
			{error && (
				<FeedbackMessage>
					<strong>{error.retryAfter ? "AI rate limit reached" : "AI assistant failed"}: </strong>
					{error.message}
					{error.retryAfter && ` Try again in ${error.retryAfter} seconds.`}
				</FeedbackMessage>
			)}
			{promptOpen && (
				<Modal title="AI Assistant" onClose={() => setPromptOpen(false)}>
					<p className="mt-2 text-sm text-primary-dark/75">
						Describe the role or edits you want. Matching fields will be filled or updated; anything unspecified stays untouched.
					</p>
					<Textarea
						compact
						label="Prompt"
						className="mt-3"
						ref={inputRef}
						id="ai-job-prompt"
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
					/>
					<div className="mt-3 flex flex-wrap items-center justify-end gap-2">
						<span className="mr-auto text-xs text-primary-dark/70">{prompt.length}/{PROMPT_LIMIT} · Ctrl+Enter</span>
						<Button type="button" size="sm" variant="secondary" onClick={() => setPromptOpen(false)}>Cancel</Button>
						<Button type="button" size="sm" disabled={!prompt.trim()} onClick={() => void runAssistant()}>Generate</Button>
					</div>
				</Modal>
			)}
		</div>
	);
}
