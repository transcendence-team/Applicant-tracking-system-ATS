export function getVisiblePages(page: number, totalPages: number): number[] {
	return [...new Set([1, totalPages, page - 1, page, page + 1])]
		.filter((number) => number >= 1 && number <= totalPages)
		.sort((a, b) => a - b);
}
