"use client";

import { buttonStyles } from "./Button";
import { getVisiblePages } from "@/utils/pagination";

const inactivePage = "border bg-white border-primary/20 text-primary enabled:hover:bg-primary-light focus-visible:outline-primary";
const regularStep = `cursor-pointer rounded-[10px] px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 ${inactivePage}`;

type PaginationProps = {
	page: number;
	totalPages: number;
	total?: number;
	loading?: boolean;
	compact?: boolean;
	ariaLabel?: string;
	onPageChange: (page: number) => void;
};

export default function Pagination({
	page,
	totalPages,
	total,
	loading = false,
	compact = false,
	ariaLabel = "Pagination",
	onPageChange,
}: PaginationProps) {
	if (totalPages <= 1) return null;

	const stepButton = compact ? buttonStyles("outline", "xs") : regularStep;
	const spacing = compact ? "shrink-0 gap-2 pt-3 text-xs" : "flex-wrap gap-3 pt-4";

	return (
		<nav
			aria-label={ariaLabel}
			className={`flex items-center justify-center border-t border-primary/15 ${spacing}`}
		>
			<button
				type="button"
				disabled={page <= 1 || loading}
				onClick={() => onPageChange(page - 1)}
				className={stepButton}
			>
				{compact ? "← Previous" : "Previous"}
			</button>
			<span className={compact ? "font-medium text-primary-dark/70" : "text-sm text-primary-dark/75"}>
				Page {page} of {totalPages}
				{typeof total === "number" ? ` · ${total} result${total === 1 ? "" : "s"}` : ""}
			</span>
			{!compact && getVisiblePages(page, totalPages).map((pageNumber, index, pages) => (
				<span key={pageNumber} className="flex items-center gap-3">
					{index > 0 && pages[index - 1] < pageNumber - 1 && (
						<span aria-hidden="true" className="text-sm text-primary-dark/70">
							…
						</span>
					)}
					<button
						type="button"
						disabled={loading}
						aria-current={pageNumber === page ? "page" : undefined}
						onClick={() => onPageChange(pageNumber)}
						className={`h-9 min-w-9 cursor-pointer rounded-[10px] px-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 ${
							pageNumber === page
								? "bg-primary text-white focus-visible:outline-primary"
								: inactivePage
						}`}
					>
						{pageNumber}
					</button>
				</span>
			))}
			<button
				type="button"
				disabled={page >= totalPages || loading}
				onClick={() => onPageChange(page + 1)}
				className={stepButton}
			>
				{compact ? "Next →" : "Next"}
			</button>
		</nav>
	);
}
