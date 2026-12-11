import { Suspense } from "react";
import MyApplicationsPage from "./MyApplications";

export default function MyApplications()
{
	return (
		<Suspense>
			<MyApplicationsPage/>
		</Suspense>
	);
}