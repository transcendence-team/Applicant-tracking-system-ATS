import { Suspense } from "react";
import type { Metadata } from "next";
import { getServerJobs } from "@/utils/serverFetch";
import BrowseJobsPage from "./(applicant)/BrowseJobs";

export const metadata: Metadata = {
	title: "Browse Jobs",
};

export default async function Dashboard()
{
	const { jobs, error } = await getServerJobs();

	return (
		<Suspense>
			<BrowseJobsPage initialJobs={jobs} initialError={error} />
		</Suspense>
	);
}