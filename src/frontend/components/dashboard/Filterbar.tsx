"use client"
import { useRouter, usePathname, useSearchParams } from "next/navigation";

const choices = [
	{ key: "city", label: "City", options: ["Casablanca", "Rabat", "Marrakech", "Agadir"] },
	{ key: "mode", label: "Work mode", options: ["On-site", "Remote", "Hybrid"] },
	{ key: "type", label: "Contract type", options: ["Full time", "Part time", "Internship"] },
];

const field = "h-10 px-3 rounded-[12px] bg-background text-sm";

export default function Filterbar()
{
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();

	function setParam(key: string, value: string) {
		const params = new URLSearchParams(searchParams.toString());
		if (value)
			params.set(key, value);
		else
			params.delete(key);
		router.replace(`${pathname}?${params.toString()}`);
	}

	return (
		<div className="p-3 rounded-[20px] bg-[#EDEDED] flex flex-wrap items-center gap-3 mb-6">
			{choices.map((c) => (<select
					className={field}
					key={c.key}
					value={searchParams.get(c.key) ?? ""}
					onChange={(e) => setParam(c.key, e.target.value)}>
					<option value="">{c.label}</option>
						{c.options.map((o) => (<option key={o} value={o}>{o}</option>))}
					</select>))}

			{["min", "max"].map((key) => (
				<input
					className={`${field} w-32`}
					key={key + (searchParams.get(key) ?? "")}
					type="number"
					min={0}
					placeholder={key === "min" ? "Min salary" : "Max salary"}
					defaultValue={searchParams.get(key) ?? ""}
					onBlur={(e) => setParam(key, e.target.value)}
					onKeyDown={(e) => {if (e.key === "Enter") setParam(key, e.currentTarget.value);}}/>
			))}

			<button className="h-10 px-4 rounded-[12px] bg-[#1A1A1A] text-white text-sm cursor-pointer hover:bg-black ml-auto"
				onClick={() => router.replace(pathname)}>Reset</button>
		</div>
	);
}