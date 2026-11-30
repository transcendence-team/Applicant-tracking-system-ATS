
import JobCard from "@/components/dashboard/JobCard";
import PageHeader from "@/components/dashboard/PageHeader";
import Filterbar from "@/components/dashboard/Filterbar";

const jobs = [
	{ id: 1, title: "Frontend developer", location: "Casablanca", workMode: "On-site", contractType: "Full time", salaryMin: 6000, salaryMax: 7000 },
	{ id: 2, title: "Backend developer", location: "Rabat", workMode: "Remote", contractType: "Internship", salaryMin: 3500, salaryMax: 5000 },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salaryMin: 4000, salaryMax: 6500 },
	{ id: 4, title: "DEVOPS Engineer", location: "Agadir", workMode: "On-site", contractType: "Internship", salaryMin: 3000, salaryMax: 6000 },
	{ id: 5, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salaryMin: 4000, salaryMax: 6500 },
	{ id: 6, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salaryMin: 4000, salaryMax: 6500 },
	{ id: 7, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salaryMin: 4000, salaryMax: 6500 },


];

export default async function BrowseJobs({searchParams}: {searchParams: Promise<Record<string, string | undefined>>})
{
	const { city, mode, type, min, max } = await searchParams;

	const filtered = jobs.filter((job) =>
		(!city || job.location === city) &&
		(!mode || job.workMode === mode) &&
		(!type || job.contractType === type) &&
		(!min || job.salaryMax >= Number(min)) &&
		(!max || job.salaryMin <= Number(max))
	);

	return (
	<div className="h-full flex flex-col">
		<PageHeader title="Browse jobs" subtitle={`Available: ${filtered.length}`}/>
		<Filterbar />
		<div className="flex-1 min-h-0 overflow-y-auto">
		{filtered.length === 0 ? ( <p className="text-[#1A1A1A]/70 pl-6">No jobs found.</p>) : (
			<div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
				{filtered.map((job) => ( <JobCard key={job.id} job={job}/> ))}
			</div>)}
		</div>
		{/* <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6"> */}
			{/* {jobs.map((job) => (<JobCard key={job.id} job={job}/>))} */}
		{/* </div> }*/}
	</div>);
}