import type { Application } from "@/utils/applications";
import AppProgress from "./AppProgress";

type AppRowProps = {
	application: Application;
};

export default function AppRow({ application }: AppRowProps)
{
	const appliedDate = new Date(application.appliedAt).toLocaleDateString
	("en-GB", {day: "2-digit", month: "short", year: "numeric"} );

  return (
	<div className="flex flex-col gap-5 rounded-[14px] bg-[#EDEDED] p-5 lg:flex-row lg:items-center lg:justify-between">
		<div className="min-w-0">
		<h3 className="text-lg font-semibold text-black">{application.jobTitle}</h3>

		<p className="mt-1 text-xs text-[#1A1A1A]/60">
			{application.location ?? "Location not specified"}
		</p>

		<div className="mt-2 flex flex-wrap items-center gap-2">
		  {application.employmentType && (
			<span className="rounded-[10px] border border-[#1A1A1A] px-3 py-1 text-[10px] font-medium text-[#1A1A1A]">
				{application.employmentType.replaceAll("_", " ")}
			</span> )}

		  <span className="text-xs text-[#1A1A1A]/60">Applied {appliedDate}</span>
		</div>
		</div>

		<div className="w-full lg:w-[65%]">
			<AppProgress stage={application.stage} outcome={application.outcome}/>
		</div>
	</div>
	);
}
