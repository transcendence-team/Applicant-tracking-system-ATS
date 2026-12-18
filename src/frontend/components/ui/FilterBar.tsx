"use client";

import { useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Modal from "./Modal";

const mobileQuery = "(width < 48rem)";

function subscribeToWidth(notify: () => void) {
	const media = window.matchMedia(mobileQuery);
	media.addEventListener("change", notify);
	return () => media.removeEventListener("change", notify);
}

type FilterBarProps = {
	label: string;
	searchLabel: string;
	placeholder: string;
	search: string;
	searchMaxLength?: number;
	onSearchKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
	onSearch: (value: string) => void;
	onReset: () => void;
	activeCount: number;
	actions?: ReactNode;
	children: ReactNode;
};

export const filterControl = "h-11 min-w-0 rounded-xl border border-primary/20 bg-white px-3 text-base font-normal text-primary-dark focus:outline-2 focus:outline-primary md:h-10 md:text-sm";

export function FilterField({ label, children }: { label: string; children: ReactNode }) {
	return (
		<label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-primary-dark/80">
			{label}
			{children}
		</label>
	);
}

export default function FilterBar({
	label, searchLabel, placeholder, search, searchMaxLength = 250, onSearchKeyDown,
	onSearch, onReset, activeCount, actions, children,
}: FilterBarProps) {
	const [expanded, setExpanded] = useState(false);
	const mobile = useSyncExternalStore(subscribeToWidth, () => window.matchMedia(mobileQuery).matches, () => false);
	const panelId = useId();
	const toggle = useRef<HTMLButtonElement>(null);

	return (
		<section aria-label={label} className="@container mb-5 w-full shrink-0 rounded-[20px] bg-primary-light p-3 text-primary-dark">
			<div className="flex flex-wrap items-center gap-2">
				<input
					type="search"
					aria-label={searchLabel}
					placeholder={placeholder}
					value={search}
					onChange={(event) => onSearch(event.target.value)}
					onKeyDown={onSearchKeyDown}
					maxLength={searchMaxLength}
					className={`${filterControl} basis-full @lg:flex-1`}
				/>
				<button
					ref={toggle}
					type="button"
					aria-expanded={expanded}
					aria-haspopup={mobile ? "dialog" : undefined}
					aria-controls={panelId}
					onClick={() => setExpanded(!expanded)}
					className="primary-action flex h-10 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm font-medium"
				>
					Filters{activeCount > 0 && ` (${activeCount})`}
					<svg aria-hidden="true" viewBox="0 0 16 16" className={`size-4 ${expanded ? "rotate-180" : ""}`}>
						<path d="m3 6 5 5 5-5" stroke="currentColor" strokeWidth="1.6" fill="none" />
					</svg>
				</button>
				<button type="button" onClick={onReset} className="secondary-action h-10 cursor-pointer rounded-xl px-3 text-sm font-medium">
					Reset
				</button>
				{actions}
			</div>
			{mobile ? (
				<Modal
					variant="sheet"
					id={panelId}
					title={label}
					open={expanded}
					onClose={() => setExpanded(false)}
					footer={
						<div className="flex gap-3">
							<button type="button" onClick={onReset} className="secondary-action h-12 cursor-pointer rounded-xl px-5 font-medium">
								Reset
							</button>
							<button type="button" onClick={() => setExpanded(false)} className="primary-action h-12 flex-1 cursor-pointer rounded-xl font-medium">
								Show results
							</button>
						</div>
					}
				>
					<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
				</Modal>
			) : (
				<div
					id={panelId}
					hidden={!expanded}
					onKeyDown={(event) => {
						if (event.key === "Escape") {
							toggle.current?.focus();
							setExpanded(false);
						}
					}}
					className="mt-3 grid max-h-[36dvh] grid-cols-1 gap-3 overflow-y-auto overscroll-contain p-0.5 @sm:grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4"
				>
					{children}
				</div>
			)}
		</section>
	);
}
