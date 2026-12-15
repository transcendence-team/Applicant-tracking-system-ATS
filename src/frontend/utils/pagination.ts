const MAX_SALARY_INT = 2_147_483_647;

export function getVisiblePages(page: number, totalPages: number): number[] {
	return [...new Set([1, totalPages, page - 1, page, page + 1])]
		.filter((number) => number >= 1 && number <= totalPages)
		.sort((a, b) => a - b);
}

export function sanitizeSalaryInput(raw: string): string {
	const trimmed = raw.trim();
	if (trimmed === "") return "";
	const num = Number(trimmed);
	if (!Number.isFinite(num) || num < 0) return "";
	return String(Math.min(MAX_SALARY_INT, Math.floor(num)));
}

export function buildCleanSearchParams(
	source: URLSearchParams,
	allowedKeys: readonly string[],
): { params: URLSearchParams; validationError: string | null } {
	const params = new URLSearchParams();
	for (const key of allowedKeys) {
		const raw = source.get(key);
		if (raw === null) continue;
		const value = raw.trim();
		if (!value) continue;
		if (key === "salaryMin" || key === "salaryMax") {
			const clean = sanitizeSalaryInput(value);
			if (clean) params.set(key, clean);
			continue;
		}
		params.set(key, value);
	}

	const salaryMin = params.get("salaryMin");
	const salaryMax = params.get("salaryMax");
	if (salaryMin !== null && salaryMax !== null && Number(salaryMin) > Number(salaryMax)) {
		return { params, validationError: "Minimum salary cannot exceed maximum salary." };
	}

	const dateFrom = params.get("dateFrom");
	const dateTo = params.get("dateTo");
	if (dateFrom && dateTo && dateFrom > dateTo) {
		return { params, validationError: "Start date cannot be after end date." };
	}

	return { params, validationError: null };
}
