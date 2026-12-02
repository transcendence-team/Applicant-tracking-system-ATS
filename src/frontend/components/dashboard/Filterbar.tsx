"use client"
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { formatEmploymentType } from "@/utils/jobs";

const field = "h-10 px-3 rounded-[12px] bg-white text-sm";

export default function FilterBar({ cities, types }: { cities: string[]; types: string[] }) {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();

	function setParam(key: string, value: string) {
		const params = new URLSearchParams(searchParams.toString());
		if (value) params.set(key, value);
		else params.delete(key);
		router.replace(`${pathname}?${params.toString()}`);
	}

	const selects = [
		{ key: "city", label: "All cities", options: cities.map((c) => ({ value: c, text: c })) },
		{ key: "type", label: "All contract types", options: types.map((t) => ({ value: t, text: formatEmploymentType(t) })) },
	];

	return (
		<div className="p-3 rounded-[20px] bg-[#EDEDED] flex flex-wrap items-center gap-3">
			{selects.map((s) => (
				<select
					key={s.key}
					value={searchParams.get(s.key) ?? ""}
					onChange={(e) => setParam(s.key, e.target.value)}
					className={field}
				>
					<option value="">{s.label}</option>
					{s.options.map((o) => (
						<option key={o.value} value={o.value}>{o.text}</option>
					))}
				</select>
			))}

			{["min", "max"].map((key) => (
				<input
					key={key + (searchParams.get(key) ?? "")}
					type="number"
					min={0}
					placeholder={key === "min" ? "Min salary" : "Max salary"}
					defaultValue={searchParams.get(key) ?? ""}
					onBlur={(e) => setParam(key, e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter") setParam(key, e.currentTarget.value);
					}}
					className={`${field} w-32`}
				/>
			))}

			<button
				onClick={() => router.replace(pathname)}
				className="ml-auto h-10 px-4 rounded-[12px] bg-[#1A1A1A] text-white text-sm cursor-pointer hover:bg-black"
			>
				Reset
			</button>
		</div>
	);
}