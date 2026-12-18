"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

type BottomSheetProps = {
	id?: string;
	title: string;
	open: boolean;
	onClose: () => void;
	children: ReactNode;
	footer?: ReactNode;
};

export default function BottomSheet({ id, title, open, onClose, children, footer }: BottomSheetProps) {
	const dialogRef = useRef<HTMLDialogElement>(null);
	const titleId = useId();

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!open || !dialog) return;
		dialog.showModal();
		return () => dialog.close();
	}, [open]);

	return (
		<dialog
			id={id}
			ref={dialogRef}
			aria-labelledby={titleId}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			onClick={(event) => {
				if (event.target === event.currentTarget) onClose();
			}}
			className="fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none max-h-none overflow-hidden rounded-t-3xl bg-white p-0 text-primary-dark backdrop:bg-primary-dark/45"
		>
			<div className="flex max-h-[85dvh] flex-col pb-[env(safe-area-inset-bottom)]">
				<header className="flex shrink-0 items-center justify-between gap-3 border-b border-primary/15 px-5 py-3">
					<h2 id={titleId} className="text-lg font-semibold">{title}</h2>
					<button
						type="button"
						aria-label="Close"
						onClick={onClose}
						className="secondary-action size-11 cursor-pointer rounded-full text-xl"
					>
						×
					</button>
				</header>
				<div className="min-h-0 overflow-y-auto overscroll-contain p-5">{children}</div>
				{footer && <footer className="shrink-0 border-t border-primary/15 p-4">{footer}</footer>}
			</div>
		</dialog>
	);
}
