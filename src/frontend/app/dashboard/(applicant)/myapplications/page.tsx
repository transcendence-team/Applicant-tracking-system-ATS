import { Suspense } from "react";
import type { Metadata } from "next";
import { getServerApplications } from "@/utils/serverFetch";
import MyApplicationsPage from "./MyApplications";

export const metadata: Metadata = {
	title: "My Applications",
};

export default async function MyApplications()
{
	const { applications, error } = await getServerApplications();

	return (
		<Suspense>
			<MyApplicationsPage initialApplications={applications} initialError={error} />
		</Suspense>
	);
}