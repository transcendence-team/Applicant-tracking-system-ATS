"use client";

import { useEffect, useRef, useState } from "react";
import { authFetch } from "@/utils/auth";

type Props = {
	title: string;
	location: string;
	employmentType: string;
	workArrangement: string;
	onUse: (description: string) => void;
};

type StreamError = {
	message: string;
	retryAfter?: string;
};

const promptLimit = 2800;

function appendStreamFrame(frame: string, appendToken: (token: string) => void): void {
	const data = frame
		.split(/\r\n|\r|\n/)
		.filter((line) => line.startsWith("data:"))
		.map((line) => line.slice(5).replace(/^ /, ""))
		.join("\n");
	if (!data || data === "[DONE]") return;

	let payload: unknown;
	try {
		payload = JSON.parse(data);
	} catch {
		throw new Error("The AI service returned an invalid stream response.");
	}

	if (typeof payload !== "object" || payload === null) {
		throw new Error("The AI service returned an invalid stream response.");
	}
	if ("error" in payload) {
		throw new Error(
			"message" in payload && typeof payload.message === "string"
				? payload.message
				: "AI generation failed. Please try again.",
		);
	}
	if ("token" in payload && typeof payload.token === "string") {
		appendToken(payload.token);
	}
}

export default function AiDescriptionAssistant({
	title,
	location,
	employmentType,
	workArrangement,
	onUse,
}: Props) {
	const [prompt, setPrompt] = useState("");
	const [output, setOutput] = useState("");
	const [streaming, setStreaming] = useState(false);
	const [stopped, setStopped] = useState(false);
	const [error, setError] = useState<StreamError | null>(null);
	const controllerRef = useRef<AbortController | null>(null);

	useEffect(() => {
		const controller = controllerRef;
		return () => controller.current?.abort();
	}, []);

	async function generateDescription() {
		const instructions = prompt.trim();
		if (!instructions || streaming) return;

		const context = [
			"Write a clear, professional, inclusive job description using the provided job details and HR instructions.",
			`Job title: ${title.trim() || "Not specified"}`,
			`Location: ${location.trim() || "Not specified"}`,
			`Employment type: ${employmentType || "Not specified"}`,
			`Work arrangement: ${workArrangement || "Not specified"}`,
			`HR instructions: ${instructions}`,
		].join("\n");

		const controller = new AbortController();
		controllerRef.current = controller;
		setStreaming(true);
		setStopped(false);
		setError(null);
		setOutput("");

		try {
			const response = await authFetch("/api/ats/ai/stream", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Accept": "text/event-stream",
				},
				body: JSON.stringify({ prompt: context }),
				signal: controller.signal,
			});

			if (!response.ok) {
				const body = await response.json().catch(() => null) as { message?: string } | null;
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
			let streamError: Error | null = null;
			const consumeFrame = (frame: string) => {
				try {
					appendStreamFrame(frame, (token) => setOutput((current) => current + token));
				} catch (caught) {
					streamError = caught instanceof Error ? caught : new Error("AI generation failed.");
				}
			};

			try {
				while (!controller.signal.aborted) {
					const { value, done } = await reader.read();
					if (value) buffer += decoder.decode(value, { stream: !done });
					if (done) buffer += decoder.decode();

					let separator = /\r\n\r\n|\n\n|\r\r/.exec(buffer);
					while (separator?.index !== undefined) {
						consumeFrame(buffer.slice(0, separator.index));
						buffer = buffer.slice(separator.index + separator[0].length);
						if (streamError) throw streamError;
						separator = /\r\n\r\n|\n\n|\r\r/.exec(buffer);
					}
					if (done) break;
				}

				if (controller.signal.aborted) {
					setStopped(true);
				} else if (buffer.trim()) {
					consumeFrame(buffer);
					if (streamError) throw streamError;
				}
			} finally {
				await reader.cancel().catch(() => undefined);
			}
		} catch (caught) {
			if (controller.signal.aborted) {
				setStopped(true);
			} else {
				setError({
					message: caught instanceof Error ? caught.message : "Could not generate a job description.",
				});
			}
		} finally {
			if (controllerRef.current === controller) controllerRef.current = null;
			setStreaming(false);
		}
	}

	return (
		<section className="mt-3 space-y-3 rounded-[14px] border border-[#EAEAEA] bg-[#FAFAFA] p-4">
			<div>
				<h3 className="text-sm font-semibold text-[#1A1A1A]">AI description assistant</h3>
				<p className="mt-1 text-xs text-[#1A1A1A]/60">
					Describe what the posting should emphasize. Job details above are included automatically.
				</p>
			</div>

			<label htmlFor="ai-description-prompt" className="sr-only">
				Instructions for the AI assistant
			</label>
			<textarea
				id="ai-description-prompt"
				rows={3}
				maxLength={promptLimit}
				value={prompt}
				onChange={(event) => setPrompt(event.target.value)}
				disabled={streaming}
				placeholder="For example: highlight mentoring, accessibility, and experience with distributed systems."
				className="w-full rounded-[12px] border border-[#DEDEDE] bg-white p-3.5 text-sm outline-none focus:border-[#1A1A1A] disabled:opacity-60"
			/>

			<div className="flex flex-wrap items-center justify-between gap-3">
				<span className="text-xs text-[#1A1A1A]/50">
					{prompt.length}/{promptLimit}
				</span>
				<div className="flex flex-wrap gap-2">
					{streaming ? (
						<button
							type="button"
							onClick={() => controllerRef.current?.abort()}
							className="h-9 cursor-pointer rounded-[10px] border border-[#DEDEDE] bg-white px-4 text-xs font-semibold text-[#1A1A1A] hover:bg-[#F0F0F0]"
						>
							Stop generation
						</button>
					) : (
						<button
							type="button"
							onClick={() => void generateDescription()}
							disabled={!prompt.trim()}
							className="h-9 cursor-pointer rounded-[10px] bg-[#1A1A1A] px-4 text-xs font-semibold text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-40"
						>
							Generate description
						</button>
					)}
					<button
						type="button"
						onClick={() => onUse(output)}
						disabled={!output.trim() || streaming}
						className="h-9 cursor-pointer rounded-[10px] border border-[#DEDEDE] bg-white px-4 text-xs font-semibold text-[#1A1A1A] hover:bg-[#F0F0F0] disabled:cursor-not-allowed disabled:opacity-40"
					>
						Use generated text
					</button>
				</div>
			</div>

			{streaming && (
				<p role="status" className="text-xs font-medium text-[#1A1A1A]/65">
					Generating response…
				</p>
			)}
			{stopped && (
				<p role="status" className="text-xs text-[#1A1A1A]/65">
					Generation stopped. You can use the partial response or try again.
				</p>
			)}
			{error && (
				<div role="alert" className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
					<p className="font-semibold">
						{error.retryAfter ? "AI rate limit reached" : "Could not generate description"}
					</p>
					<p className="mt-1">{error.message}</p>
					{error.retryAfter && (
						<p className="mt-1 text-xs">Try again in {error.retryAfter} seconds.</p>
					)}
				</div>
			)}
			{output && (
				<div className="max-h-64 overflow-y-auto rounded-[12px] border border-[#E5E5E5] bg-white p-3.5">
					<p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#1A1A1A]/50">
						{streaming ? "Live response" : "Generated response"}
					</p>
					<p className="whitespace-pre-wrap text-sm leading-6 text-[#1A1A1A]">{output}</p>
				</div>
			)}
		</section>
	);
}
