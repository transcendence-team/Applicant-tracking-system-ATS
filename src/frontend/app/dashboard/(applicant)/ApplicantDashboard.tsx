import { Suspense } from "react";
import { getServerJobs } from "@/utils/serverFetch";
import BrowseJobsPage from "./BrowseJobs";

export default async function ApplicantDashboard() {
	const { jobs, error } = await getServerJobs();

	return (
		<Suspense>
			<BrowseJobsPage initialJobs={jobs} initialError={error} />
		</Suspense>
	);
}
