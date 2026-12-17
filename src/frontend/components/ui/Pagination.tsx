"use client";

import { getVisiblePages } from "@/utils/pagination";

const inactivePage = "border bg-white border-primary/20 text-primary enabled:hover:bg-primary-light focus-visible:outline-primary";
const stepButton = `cursor-pointer rounded-[10px] px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 ${inactivePage}`;

type PaginationProps = {
	page: number;
	totalPages: number;
	total?: number;
	loading?: boolean;
	ariaLabel?: string;
	onPageChange: (page: number) => void;
};

export default function Pagination({
	page,
	totalPages,
	total,
	loading = false,
	ariaLabel = "Pagination",
	onPageChange,
}: PaginationProps) {
	if (totalPages <= 1) return null;

	return (
		<nav
			aria-label={ariaLabel}
			className="flex flex-wrap items-center justify-center gap-3 border-t border-primary/15 pt-4"
		>
			<button
				type="button"
				disabled={page <= 1 || loading}
				onClick={() => onPageChange(page - 1)}
				className={stepButton}
			>
				Previous
			</button>
			<span className="text-sm text-primary-dark/75">
				Page {page} of {totalPages}
				{typeof total === "number" ? ` · ${total} result${total === 1 ? "" : "s"}` : ""}
			</span>
			{getVisiblePages(page, totalPages).map((pageNumber, index, pages) => (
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
				Next
			</button>
		</nav>
	);
}
