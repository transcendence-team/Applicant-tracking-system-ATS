"use client";

import { getVisiblePages } from "@/utils/pagination";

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
			className="flex flex-wrap items-center justify-center gap-3 border-t border-[#EDEDED] pt-4"
		>
			<button
				type="button"
				disabled={page <= 1 || loading}
				onClick={() => onPageChange(page - 1)}
				className="cursor-pointer rounded-[10px] border border-[#E5E5E5] bg-white px-4 py-2 text-sm font-medium text-[#1A1A1A] hover:bg-[#F5F5F5] disabled:cursor-not-allowed disabled:opacity-40"
			>
				Previous
			</button>
			<span className="text-sm text-[#1A1A1A]/70">
				Page {page} of {totalPages}
				{typeof total === "number" ? ` · ${total} result${total === 1 ? "" : "s"}` : ""}
			</span>
			{getVisiblePages(page, totalPages).map((pageNumber, index, pages) => (
				<span key={pageNumber} className="flex items-center gap-3">
					{index > 0 && pages[index - 1] < pageNumber - 1 && (
						<span aria-hidden="true" className="text-sm text-[#1A1A1A]/50">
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
								? "bg-[#1A1A1A] text-white"
								: "border border-[#E5E5E5] bg-white text-[#1A1A1A] hover:bg-[#F5F5F5]"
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
				className="cursor-pointer rounded-[10px] border border-[#E5E5E5] bg-white px-4 py-2 text-sm font-medium text-[#1A1A1A] hover:bg-[#F5F5F5] disabled:cursor-not-allowed disabled:opacity-40"
			>
				Next
			</button>
		</nav>
	);
}
