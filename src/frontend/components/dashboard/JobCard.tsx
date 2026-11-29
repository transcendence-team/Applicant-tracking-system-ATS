import Link from "next/link";
import Tag from "@/components/Tag";

export type Job = {
	id: number;
	title: string;
	location: string;
	workMode: string;
	contractType: string;
	salary: string;
};

export default function JobCard({ job }: { job: Job }) {
	return (
		<div className="w-full p-5 rounded-[20px] bg-[#D9D9D9] flex flex-col gap-3">
			<div className="min-w-0">
				<h3 className="text-xl font-semibold truncate">{job.title}</h3>
				<p className="text-xs text-[#1A1A1A]/70 truncate">{job.location}</p>
			</div>

			<div className="flex flex-wrap gap-2">
				<Tag>{job.workMode}</Tag>
				<Tag>{job.contractType}</Tag>
			</div>

			<div className="mt-auto flex items-center justify-between gap-2">
				<span className="text-xs font-light">{job.salary}</span>
				<Link
					href={`/dashboard/jobs/${job.id}`}
					className="px-4 py-1 rounded-[10px] bg-[#1A1A1A] text-white text-xs font-medium hover:bg-black"
				>
					view more
				</Link>
			</div>
		</div>
	);
}