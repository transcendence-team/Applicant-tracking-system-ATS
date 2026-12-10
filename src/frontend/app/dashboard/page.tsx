import { Suspense } from "react";
import BrowseJobsPage from "./(applicant)/BrowseJobs";

export default function Dashboard()
{
	return (
	<Suspense>
		<BrowseJobsPage/>
	</Suspense>
	);
}