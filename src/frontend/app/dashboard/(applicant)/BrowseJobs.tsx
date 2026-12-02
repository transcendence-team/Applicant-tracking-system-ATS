
"use client"
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getJobs, type Job } from "@/utils/jobs";
import PageHeader from "@/components/dashboard/PageHeader";
import FilterBar from "@/components/dashboard/Filterbar";
import JobGrid from "@/components/dashboard/JobGrid";

export default function BrowseJobs() {
	const searchParams = useSearchParams();
	const [jobs, setJobs] = useState<Job[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	useEffect(() => {
		let cancelled = false;

		getJobs()
			.then((data) => { if (!cancelled) setJobs(data); })
			.catch((e) => {
				console.error(e);
				if (!cancelled) setError("Could not load jobs. Please try again later.");
			})
			.finally(() => { if (!cancelled) setLoading(false); });

		return () => { cancelled = true; };
	}, []);

	const city = searchParams.get("city");
	const type = searchParams.get("type");
	const min = searchParams.get("min");
	const max = searchParams.get("max");

	const filtered = jobs.filter((job) =>
		(!city || job.location === city) &&
		(!type || job.employmentType === type) &&
		(!min || (job.salaryMax ?? job.salaryMin ?? -1) >= Number(min)) &&
		(!max || (job.salaryMin ?? job.salaryMax ?? Infinity) <= Number(max))
	);

	const cities = [...new Set(jobs.map((j) => j.location).filter((l): l is string => l !== null))];
	const types = [...new Set(jobs.map((j) => j.employmentType).filter((t): t is string => t !== null))];

	return (
		<div className="h-full flex flex-col">
			<PageHeader
				title="Browse jobs"
				subtitle={loading ? "Loading..." : error ? "" : `Available: ${filtered.length}`}
			/>
			<div className="mb-6">
				<FilterBar cities={cities} types={types} />
			</div>
			<div className="flex-1 min-h-0 overflow-y-auto">
				{loading ? (
					<p className="text-[#1A1A1A]/70">Loading jobs...</p>
				) : error ? (
					<p className="text-red-600">{error}</p>
				) : filtered.length === 0 ? (
					<p className="text-[#1A1A1A]/70">No jobs found.</p>
				) : (
					<JobGrid jobs={filtered} />
				)}
			</div>
		</div>
	);
}





// import JobCard from "@/components/dashboard/JobCard";
// import PageHeader from "@/components/dashboard/PageHeader";
// import Filterbar from "@/components/dashboard/Filterbar";
// import JobGrid from "@/components/dashboard/JobGrid";

// const jobs = [
// 	{ id: 1, title: "Frontend developer", location: "Casablanca", workMode: "On-site", contractType: "Full time", salaryMin: 6000, salaryMax: 7000, description: "Build and maintain our web interfaces. and lkadsjalkfjkd lsadsoiafj oijweoafh ehwpiofjawi jfsidofjsaioj pfodsjoif jaois fuh ufhuieh uiwhf uewiauhfeuwh iuehsuifh sdfjksh uih iuhuh euejh apaah sdfafesfew fwefwfwe fwwfewfewfewafdsjkfoiajsdifjodij id sajlkj jaiodj jifa dsfsdfsdfsd fds fds afdsijoijoi ijoijewoi fhh hoishefs", requirements: ["2+ years of React", "TypeScript", "Tailwind CSS"], deadline: "2026-12-31" },
// 	{ id: 2, title: "Backend developer", location: "Rabat", workMode: "Remote", contractType: "Internship", salaryMin: 3500, salaryMax: 5000, description: "Build and maintain our web interfaces.", requirements: ["2+ years of React", "TypeScript", "Tailwind CSS"], deadline: "2026-12-31"  },
// 	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salaryMin: 4000, salaryMax: 6500, description: "Build and maintain our web interfaces.", requirements: ["2+ years of React", "TypeScript", "Tailwind CSS"], deadline: "2026-12-31"  },
// 	{ id: 4, title: "DEVOPS Engineer", location: "Agadir", workMode: "On-site", contractType: "Internship", salaryMin: 3000, salaryMax: 6000, description: "Build and maintain our web interfaces.", requirements: ["2+ years of React", "TypeScript", "Tailwind CSS"], deadline: "2026-12-31"  },
// 	{ id: 5, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salaryMin: 4000, salaryMax: 6500, description: "Build and maintain our web interfaces.", requirements: ["2+ years of React", "TypeScript", "Tailwind CSS"], deadline: "2026-12-31"  },
// 	{ id: 6, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salaryMin: 4000, salaryMax: 6500, description: "Build and maintain our web interfaces.", requirements: ["2+ years of React", "TypeScript", "Tailwind CSS"], deadline: "2026-12-31"  },
// 	{ id: 7, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salaryMin: 4000, salaryMax: 6500, description: "Build and maintain our web interfaces.", requirements: ["2+ years of React", "TypeScript", "Tailwind CSS"], deadline: "2026-12-31"  },
// ];

// export default async function BrowseJobs({searchParams}: {searchParams: Promise<Record<string, string | undefined>>})
// {
// 	const { city, mode, type, min, max } = await searchParams;

// 	const filtered = jobs.filter((job) =>
// 		(!city || job.location === city) &&
// 		(!mode || job.workMode === mode) &&
// 		(!type || job.contractType === type) &&
// 		(!min || job.salaryMax >= Number(min)) &&
// 		(!max || job.salaryMin <= Number(max))
// 	);

// 	return (
// 	<div className="h-full flex flex-col">
// 		<PageHeader title="Browse jobs" subtitle={`Available: ${filtered.length}`}/>
// 		<Filterbar />
// 		<div className="flex-1 min-h-0 overflow-y-auto">
// 			{filtered.length === 0 ? ( <p className="text-[#1A1A1A]/70 pl-6">No jobs found.</p>) : (<JobGrid jobs={filtered}/>)}
// 		</div>
// 		{/* <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6"> */}
// 			{/* {jobs.map((job) => (<JobCard key={job.id} job={job}/>))} */}
// 		{/* </div> }*/}
// 	</div>);
// }