import Tag from "@/components/dashboard/Tag";
import { formatEmploymentType, formatPostedDate, formatSalary, type Job } from "@/utils/jobs";

export default function JobCard({ job, onSelect }: { job: Job; onSelect: (job: Job) => void }) {
	return (
		<div className="w-full p-5 rounded-[20px] bg-[#D9D9D9] flex flex-col gap-3">
			<div className="min-w-0">
				<h3 className="text-xl font-semibold truncate">{job.title}</h3>
				<p className="text-xs text-[#1A1A1A]/70 truncate">
					{[job.location, formatPostedDate(job)].filter(Boolean).join(" · ")}
				</p>
			</div>

			{job.employmentType && (
				<div className="flex flex-wrap gap-2">
					<Tag>{formatEmploymentType(job.employmentType)}</Tag>
				</div>
			)}

			<div className="mt-auto flex items-center justify-between gap-2">
				<span className="text-xs font-light">{formatSalary(job.salaryMin, job.salaryMax)}</span>
				<button
					onClick={() => onSelect(job)}
					className="px-4 py-1 rounded-[10px] bg-[#1A1A1A] text-white text-xs font-medium hover:bg-black cursor-pointer"
				>
					view more
				</button>
			</div>
		</div>
	);
}




// import Link from "next/link";
// import Tag from "@/components/dashboard/Tag";

// export type Job = {
// 	id: number;
// 	title: string;
// 	location: string;
// 	workMode: string;
// 	contractType: string;
// 	salaryMin: number;
// 	salaryMax: number;
// 	description: string;
// 	requirements: string[];
// 	deadline: string;
// };

// export default function JobCard({ job, onSelect }: { job: Job, onSelect: (job: Job) => void }) {
// 	return (
// 		<div className="w-full p-5 rounded-[20px] bg-[#EDEDED] flex flex-col gap-3">
// 			<div className="min-w-0">
// 				<h3 className="text-xl font-semibold truncate">{job.title}</h3>
// 				<p className="text-xs text-[#1A1A1A]/70 truncate">{job.location}</p>
// 			</div>

// 			<div className="flex flex-wrap gap-2">
// 				<Tag>{job.workMode}</Tag>
// 				<Tag>{job.contractType}</Tag>
// 			</div>

// 			<div className="mt-auto flex items-center justify-between gap-2">
// 				<span className="text-xs font-light">
// 					{job.salaryMin / 1000}k-{job.salaryMax / 1000}k MAD
// 				</span>
// 				<button className="px-4 py-1 rounded-[10px] bg-[#1A1A1A] text-white text-xs font-medium hover:bg-black cursor-pointer"
// 				onClick={() => onSelect(job)}>view more</button>
// 			</div>
// 		</div>
// 	);
// }