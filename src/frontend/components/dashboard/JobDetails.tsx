"use client"
import { useEffect } from "react";
import { createPortal } from "react-dom";
import Tag from "@/components/dashboard/Tag";
import { formatEmploymentType, workArrangementLabels, formatPostedDate, formatSalary, type Job } from "@/utils/jobs";

export default function JobDetails({ job, onClose }: { job: Job; onClose: () => void }) {
	useEffect(() => {
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") onClose();
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [onClose]);

	return createPortal(
		<div
			onClick={onClose}
			className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
		>
			<div
				role="dialog"
				aria-modal="true"
				onClick={(e) => e.stopPropagation()}
				className="relative w-full max-w-2xl max-h-[85vh] overflow-y-auto p-8 rounded-[30px] bg-white"
			>
				<button
					onClick={onClose}
					aria-label="Close"
					className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#EDEDED] hover:bg-[#D9D9D9] cursor-pointer"
				>
					✕
				</button>

                <h2 className="text-3xl font-semibold pr-10">{job.title}</h2>
                <p className="text-[#1A1A1A]/70">
                	{[job.location, formatPostedDate(job)].filter(Boolean).join(" · ")}
                </p>
                    
                {(job.employmentType || job.workArrangement) && (
                	<div className="flex flex-wrap gap-2 mt-4">
                        {job.employmentType && <Tag>{formatEmploymentType(job.employmentType)}</Tag>}
                        {job.workArrangement && <Tag>{workArrangementLabels[job.workArrangement]}</Tag>}
                	</div>
                )}
                
                <p className="mt-4 text-sm">
                	<span className="font-semibold">Salary:</span> {formatSalary(job.salaryMin, job.salaryMax)}
                	<span className="mx-3">·</span>
                	<span className="font-semibold">Deadline:</span>{" "}
                	{job.deadline ? new Date(job.deadline).toLocaleDateString() : "No deadline"}
                </p>
                
                <h3 className="mt-6 text-lg font-semibold">Description</h3>
                <p className="mt-1 text-sm whitespace-pre-line">{job.description ?? "No description provided."}</p>
                
                <button className="mt-8 w-full h-12 rounded-[14px] bg-[#1A1A1A] text-white font-semibold hover:bg-black cursor-pointer">
                	Apply
                </button>

			</div>
		</div>,
		document.body
	);
}