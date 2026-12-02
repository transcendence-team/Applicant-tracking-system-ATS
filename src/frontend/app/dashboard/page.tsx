import { Suspense } from "react";
import BrowseJobs from "./(applicant)/BrowseJobs"

export default function Dashboard()
{
	return (
	<Suspense>
		<BrowseJobs/>
	</Suspense>
	);
}