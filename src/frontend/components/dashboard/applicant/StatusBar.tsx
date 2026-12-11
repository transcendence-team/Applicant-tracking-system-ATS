"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

const tabs = [
	{ label: "All", value: "all" },
	{ label: "In progress", value: "in-progress" },
	{ label: "Approved", value: "approved" },
	{ label: "Rejected", value: "rejected" },
	{ label: "Withdrawn", value: "withdrawn" }, ] as const;

export type ApplicationStatus = (typeof tabs)[number]["value"];

export default function StatusTabs() {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();

	const currentStatus = (searchParams.get("status") as ApplicationStatus) || "all";

	function handleStatusChange(status: ApplicationStatus)
	{
		const params = new URLSearchParams(searchParams.toString());

		if (status === "all")
			params.delete("status");
		else
			params.set("status", status);

		const query = params.toString();
		router.push(query ? `${pathname}?${query}` : pathname);
	}

	return (
	<div className="flex flex-wrap gap-3"> {tabs.map((tab) => {
		const isSelected = currentStatus === tab.value;
		return (
			<button className={`rounded-xl px-5 py-2.5 text-sm font-medium transition-colors
			${ isSelected ? "bg-[#1A1A1A] text-white" : "bg-[#D9D9D9] text-[#1A1A1A]" }`}
			key={tab.value} type="button" onClick={() => handleStatusChange(tab.value)}>
				{tab.label}
			</button>
			); })}
	</div>
	);
}