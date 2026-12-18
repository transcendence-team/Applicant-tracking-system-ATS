"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
	EMPLOYMENT_TYPES,
	POSTED_DATE_PRESETS,
	formatEmploymentType,
	workArrangementLabels,
} from "@/utils/jobs";
import { sanitizeSalaryInput } from "@/utils/pagination";

const field = "h-10 rounded-[12px] bg-white px-3 text-sm text-primary-dark placeholder:text-primary-dark/65 accent-primary focus:outline-2 focus:outline-primary";
const sortFields = [
	{ value: "createdAt", label: "Newest" },
	{ value: "title", label: "Title" },
	{ value: "salaryMin", label: "Minimum salary" },
	{ value: "deadline", label: "Deadline" },
];

export default function FilterBar() {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const urlMin = searchParams.get("salaryMin") ?? "";
	const urlMax = searchParams.get("salaryMax") ?? "";
	const [minInput, setMinInput] = useState(urlMin);
	const [maxInput, setMaxInput] = useState(urlMax);
	const [syncedUrl, setSyncedUrl] = useState({ min: urlMin, max: urlMax });

	if (syncedUrl.min !== urlMin || syncedUrl.max !== urlMax) {
		setSyncedUrl({ min: urlMin, max: urlMax });
		setMinInput(urlMin);
		setMaxInput(urlMax);
	}

	function setParam(key: string, value: string) {
		const params = new URLSearchParams(searchParams.toString());
		if (value) params.set(key, value);
		else params.delete(key);
		params.delete("page");
		const qs = params.toString();
		router.replace(qs ? `${pathname}?${qs}` : pathname);
	}

	function commitSalary(key: "salaryMin" | "salaryMax", raw: string) {
		const clean = sanitizeSalaryInput(raw);
		if (key === "salaryMin") setMinInput(clean);
		else setMaxInput(clean);
		setParam(key, clean);
	}

	function setPostedPreset(value: string) {
		const params = new URLSearchParams(searchParams.toString());
		if (value) params.set("posted", value);
		else params.delete("posted");
		params.delete("dateFrom");
		params.delete("dateTo");
		params.delete("page");
		const qs = params.toString();
		router.replace(qs ? `${pathname}?${qs}` : pathname);
	}

	const rawPosted = searchParams.get("posted") ?? "";
	const postedValue = POSTED_DATE_PRESETS.some((preset) => preset.value === rawPosted)
		? rawPosted
		: "";

	function handleReset() {
		setMinInput("");
		setMaxInput("");
		router.replace(pathname);
	}

	const salaryInputs = [
		{ key: "salaryMin" as const, placeholder: "Min salary", value: minInput, setValue: setMinInput },
		{ key: "salaryMax" as const, placeholder: "Max salary", value: maxInput, setValue: setMaxInput },
	];

	return (
		<div className="flex flex-wrap items-center gap-3 rounded-[20px] bg-primary-light p-3">
			<input
				type="search"
				maxLength={250}
				value={searchParams.get("q") ?? ""}
				onChange={(event) => setParam("q", event.target.value)}
				placeholder="Search jobs..."
				aria-label="Search jobs by keyword"
				className={`${field} min-w-48 flex-1`}
			/>

			<input
				type="search"
				maxLength={250}
				value={searchParams.get("location") ?? ""}
				onChange={(event) => setParam("location", event.target.value)}
				placeholder="Location"
				aria-label="Filter by location"
				className={`${field} w-36`}
			/>

			<select
				value={searchParams.get("employmentType") ?? ""}
				onChange={(event) => setParam("employmentType", event.target.value)}
				aria-label="Filter by employment type"
				className={field}
			>
				<option value="">All contract types</option>
				{EMPLOYMENT_TYPES.map((type) => (
					<option key={type} value={type}>{formatEmploymentType(type)}</option>
				))}
			</select>

			<select
				value={searchParams.get("workArrangement") ?? ""}
				onChange={(event) => setParam("workArrangement", event.target.value)}
				aria-label="Filter by work arrangement"
				className={field}
			>
				<option value="">All work arrangements</option>
				{Object.entries(workArrangementLabels).map(([value, label]) => (
					<option key={value} value={value}>{label}</option>
				))}
			</select>

			{salaryInputs.map((input) => (
				<input
					key={input.key}
					type="number"
					min={0}
					step={1}
					placeholder={input.placeholder}
					aria-label={input.placeholder}
					value={input.value}
					onChange={(event) => input.setValue(event.target.value)}
					onBlur={(event) => commitSalary(input.key, event.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Enter") commitSalary(input.key, event.currentTarget.value);
					}}
					className={`${field} w-32`}
				/>
			))}

			<select
				value={postedValue}
				onChange={(event) => setPostedPreset(event.target.value)}
				aria-label="Filter by posted date"
				className={field}
			>
				<option value="">Posted any time</option>
				{POSTED_DATE_PRESETS.map((preset) => (
					<option key={preset.value} value={preset.value}>{preset.label}</option>
				))}
			</select>

			<select
				value={searchParams.get("sortBy") ?? "createdAt"}
				onChange={(event) => setParam("sortBy", event.target.value)}
				aria-label="Sort jobs by"
				className={field}
			>
				{sortFields.map((sort) => (
					<option key={sort.value} value={sort.value}>{sort.label}</option>
				))}
			</select>

			<select
				value={searchParams.get("order") ?? "desc"}
				onChange={(event) => setParam("order", event.target.value)}
				aria-label="Sort order"
				className={field}
			>
				<option value="desc">Descending</option>
				<option value="asc">Ascending</option>
			</select>

			<button
				type="button"
				onClick={handleReset}
				className="ml-auto h-10 cursor-pointer rounded-[12px] primary-action px-4 text-sm"
			>
				Reset
			</button>
		</div>
	);
}
