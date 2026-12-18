"use client";

import { useId, useLayoutEffect, useRef } from "react";

const layouts = {
	default: "max-w-2xl",
	drawer: "inset-y-0 left-auto right-0 m-0 h-dvh max-h-dvh w-full max-w-xl shadow-2xl backdrop:backdrop-blur-sm",
	wide: "max-w-4xl",
	confirm: "max-w-md",
	sheet: "inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none rounded-t-3xl",
};

type ModalProps = {
	id?: string;
	open?: boolean;
	title: string;
	variant?: keyof typeof layouts;
	onClose: () => void;
	locked?: boolean;
	children: React.ReactNode;
	footer?: React.ReactNode;
};

export default function Modal({
	id, open = true, title, variant = "default", onClose, locked, children, footer,
}: ModalProps) {
	const ref = useRef<HTMLDialogElement>(null);
	const titleId = useId();
	const drawer = variant === "drawer";
	const sheet = variant === "sheet";

	useLayoutEffect(() => {
		const dialog = ref.current;
		if (!open || !dialog) return;
		if (!dialog.open) dialog.showModal();
		return () => {
			if (dialog.open) dialog.close();
		};
	}, [open]);

	return (
		<dialog
			id={id}
			ref={ref}
			aria-labelledby={titleId}
			onCancel={(event) => {
				event.preventDefault();
				if (!locked) onClose();
			}}
			onClick={(event) => {
				if (!locked && event.target === event.currentTarget) onClose();
			}}
			className={`overflow-hidden bg-white p-0 text-primary-dark backdrop:bg-primary-dark/45 ${layouts[variant]} ${
				sheet || drawer ? "" : "m-auto max-h-[90dvh] w-[calc(100%-2rem)] rounded-3xl backdrop:backdrop-blur-sm"
			}`}
		>
			<div className="flex max-h-[inherit] flex-col">
				<header className={`flex shrink-0 justify-between gap-3 ${sheet ? "items-center border-b border-primary/15 px-5 py-3" : "items-start px-5 pt-5 sm:px-6 sm:pt-6"}`}>
					<h2 id={titleId} className={`min-w-0 break-words ${variant === "default" ? "text-2xl font-semibold sm:text-3xl" : "text-xl font-bold"}`}>
						{title}
					</h2>
					{variant !== "confirm" && (
						<button
							type="button"
							aria-label="Close"
							onClick={onClose}
							disabled={locked}
							className={`secondary-action shrink-0 cursor-pointer rounded-full ${sheet ? "size-11 text-xl" : "size-9"}`}
						>
							×
						</button>
					)}
				</header>
				<div className={`min-h-0 overflow-y-auto overscroll-contain ${sheet ? "p-5" : "px-5 pb-5 sm:px-6 sm:pb-6"}`}>
					{children}
				</div>
				{footer && <footer className="shrink-0 border-t border-primary/15 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{footer}</footer>}
			</div>
		</dialog>
	);
}
