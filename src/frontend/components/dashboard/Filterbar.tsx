"use client"
import { useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { formatEmploymentType } from "@/utils/jobs";

const field = "h-10 px-3 rounded-[12px] bg-white text-sm";

function sanitizeSalaryInput(raw: string): string {
	const trimmed = raw.trim();
	if (!trimmed) return "";
	const num = Number(trimmed);
	if (!Number.isFinite(num) || num < 0) return "";
	return String(Math.floor(num));
}

export default function FilterBar({ cities, types }: { cities: string[]; types: string[] }) {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();

	const urlMin = searchParams.get("min") ?? "";
	const urlMax = searchParams.get("max") ?? "";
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
		const query = params.toString();
		router.replace(query ? `${pathname}?${query}` : pathname);
	}

	function commitSalary(key: "min" | "max", raw: string) {
		const clean = sanitizeSalaryInput(raw);
		if (key === "min") setMinInput(clean);
		else setMaxInput(clean);
		setParam(key, clean);
	}

	function handleReset() {
		setMinInput("");
		setMaxInput("");
		router.replace(pathname);
	}

	const selects = [
		{ key: "city", label: "All cities", options: cities.map((c) => ({ value: c, text: c })) },
		{ key: "type", label: "All contract types", options: types.map((t) => ({ value: t, text: formatEmploymentType(t) })) },
	];

	const salaryInputs: { key: "min" | "max"; placeholder: string; value: string; setValue: (v: string) => void }[] = [
		{ key: "min", placeholder: "Min salary", value: minInput, setValue: setMinInput },
		{ key: "max", placeholder: "Max salary", value: maxInput, setValue: setMaxInput },
	];

	return (
		<div className="p-3 rounded-[20px] bg-[#EDEDED] grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2.5 sm:gap-3">
			{selects.map((s) => (
				<select
					key={s.key}
					value={searchParams.get(s.key) ?? ""}
					onChange={(e) => setParam(s.key, e.target.value)}
					className={`${field} w-full lg:w-auto`}
				>
					<option value="">{s.label}</option>
					{s.options.map((o) => (
						<option key={o.value} value={o.value}>{o.text}</option>
					))}
				</select>
			))}

			{salaryInputs.map((input) => (
				<input
					key={input.key}
					type="number"
					min={0}
					step={1}
					placeholder={input.placeholder}
					value={input.value}
					onChange={(e) => input.setValue(e.target.value)}
					onBlur={(e) => commitSalary(input.key, e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter") commitSalary(input.key, e.currentTarget.value);
					}}
					className={`${field} w-full lg:w-32`}
				/>
			))}

			<button
				type="button"
				onClick={handleReset}
				className="sm:col-span-2 lg:col-span-1 lg:ml-auto h-10 px-4 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-medium cursor-pointer hover:bg-black"
			>
				Reset
			</button>
		</div>
	);
}