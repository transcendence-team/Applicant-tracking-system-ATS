"use client";

import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { EMPLOYMENT_TYPES, POSTED_DATE_PRESETS, formatEmploymentType, workArrangementLabels } from "@/utils/jobs";
import { sanitizeSalaryInput } from "@/utils/pagination";
import Select from "@/components/ui/Select";
import FilterBar, { FilterField, filterControl } from "@/components/ui/FilterBar";

type JobFilterBarProps = {
	view: "browse" | "postings" | "kanban";
	children?: ReactNode;
	actions?: ReactNode;
};

export const employmentOptions = EMPLOYMENT_TYPES.map((value) => ({ value, label: formatEmploymentType(value) }));
export const arrangementOptions = Object.entries(workArrangementLabels).map(([value, label]) => ({ value, label }));
const orderOptions = [
	{ value: "desc", label: "Descending" },
	{ value: "asc", label: "Ascending" },
];

const jobSort = [
	{ value: "createdAt", label: "Newest" },
	{ value: "title", label: "Title" },
	{ value: "salaryMin", label: "Minimum salary" },
	{ value: "deadline", label: "Deadline" },
];
const applicationSort = [
	{ value: "appliedAt", label: "Application date" },
	{ value: "updatedAt", label: "Last updated" },
];

export function setJobFilter(key: string, value: string) {
	const url = new URL(window.location.href);
	const params = url.searchParams;
	if (value) params.set(key, value);
	else params.delete(key);
	if (key === "posted") {
		params.delete("dateFrom");
		params.delete("dateTo");
	}
	if (key !== "candidate" && key !== "page") params.delete("page");
	if (url.href !== window.location.href) window.history.replaceState(null, "", url);
}

function SalaryField({ name, value }: { name: "salaryMin" | "salaryMax"; value: string }) {
	const [draft, setDraft] = useState<string | null>(null);

	function commit() {
		if (draft === null) return;
		const clean = sanitizeSalaryInput(draft);
		setDraft(null);
		if (clean !== value) setJobFilter(name, clean);
	}

	return (
		<FilterField label={name === "salaryMin" ? "Minimum salary" : "Maximum salary"}>
			<input
				type="number"
				min={0}
				step={1}
				placeholder="Any"
				value={draft ?? value}
				onChange={(event) => setDraft(event.target.value)}
				onBlur={commit}
				onKeyDown={(event) => {
					if (event.key === "Enter") commit();
				}}
				className={filterControl}
			/>
		</FilterField>
	);
}

export default function JobFilterBar({ view, children, actions }: JobFilterBarProps) {
	const params = useSearchParams();
	const kanban = view === "kanban";
	const sorts = kanban ? applicationSort : jobSort;
	const dateLabel = kanban ? "Applications" : "Posted";
	const rawPosted = params.get("posted") ?? "";
	const postedValue = POSTED_DATE_PRESETS.some((preset) => preset.value === rawPosted)
		? rawPosted
		: "";
	const keys = ["location", "employmentType", "workArrangement", "salaryMin", "salaryMax", "dateFrom", "dateTo"];
	if (kanban) keys.push("candidate", "jobId", "recommendation", "statusId");
	const activeCount = keys.filter((key) => params.get(key)).length
		+ Number(view === "browse" && Boolean(postedValue))
		+ Number((params.get("sortBy") ?? sorts[0].value) !== sorts[0].value)
		+ Number((params.get("order") ?? "desc") !== "desc");

	function field(name: string, fallback = "") {
		return {
			value: params.get(name) ?? fallback,
			onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
				setJobFilter(name, event.target.value),
			className: filterControl,
		};
	}

	return (
		<FilterBar
			label={kanban ? "Application filters" : "Job filters"}
			searchLabel={kanban ? "Search applications by job" : "Search jobs by keyword"}
			placeholder={view === "browse" ? "Search jobs..." : "Search job title or description..."}
			search={params.get("q") ?? ""}
			onSearch={(value) => setJobFilter("q", value)}
			onReset={() => window.history.replaceState(null, "", window.location.pathname)}
			activeCount={activeCount}
			actions={actions}
		>
			{children}
			<FilterField label="Location">
				<input type="search" maxLength={250} placeholder="Any location" {...field("location")} />
			</FilterField>
			<FilterField label="Employment type">
				<Select options={employmentOptions} placeholder="All types" {...field("employmentType")} />
			</FilterField>
			<FilterField label="Work arrangement">
				<Select options={arrangementOptions} placeholder="All arrangements" {...field("workArrangement")} />
			</FilterField>
			<SalaryField name="salaryMin" value={params.get("salaryMin") ?? ""} />
			<SalaryField name="salaryMax" value={params.get("salaryMax") ?? ""} />
			{view === "browse" ? (
				<FilterField label="Posted date">
					<Select
						options={POSTED_DATE_PRESETS}
						placeholder="Posted any time"
						value={postedValue}
						onChange={(event) => setJobFilter("posted", event.target.value)}
						className={filterControl}
					/>
				</FilterField>
			) : (
				<>
					<FilterField label={`${dateLabel} from`}>
						<input type="date" max={params.get("dateTo") || undefined} {...field("dateFrom")} />
					</FilterField>
					<FilterField label={`${dateLabel} through`}>
						<input type="date" min={params.get("dateFrom") || undefined} {...field("dateTo")} />
					</FilterField>
				</>
			)}
			<FilterField label="Sort by">
				<Select options={sorts} {...field("sortBy", sorts[0].value)} />
			</FilterField>
			<FilterField label="Sort order">
				<Select options={orderOptions} {...field("order", "desc")} />
			</FilterField>
		</FilterBar>
	);
}
