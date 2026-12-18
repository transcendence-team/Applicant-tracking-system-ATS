const dateFormat = new Intl.DateTimeFormat("en-GB", {
	day: "2-digit",
	month: "short",
	year: "numeric",
	timeZone: "UTC",
});

export function formatDate(value: string) {
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? "" : dateFormat.format(date);
}
