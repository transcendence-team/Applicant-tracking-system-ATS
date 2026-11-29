
import JobCard from "@/components/dashboard/JobCard";

const jobs = [
	{ id: 1, title: "Frontend developer", location: "Casablanca", workMode: "On-site", contractType: "Full time", salary: "6k-8.5k MAD" },
	{ id: 2, title: "Backend developer", location: "Rabat", workMode: "Remote", contractType: "Internship", salary: "3k-4k MAD" },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salary: "4k-6k MAD" },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salary: "4k-6k MAD" },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salary: "4k-6k MAD" },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salary: "4k-6k MAD" },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salary: "4k-6k MAD" },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salary: "4k-6k MAD" },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salary: "4k-6k MAD" },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salary: "4k-6k MAD" },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salary: "4k-6k MAD" },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salary: "4k-6k MAD" },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salary: "4k-6k MAD" },
	{ id: 3, title: "UI designer", location: "Marrakech", workMode: "Hybrid", contractType: "Part time", salary: "4k-6k MAD" },
];

export default function BrowseJobs() {
	return (
		<div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
			{jobs.map((job) => (<JobCard key={job.id} job={job}/>))}
		</div>
	);
}