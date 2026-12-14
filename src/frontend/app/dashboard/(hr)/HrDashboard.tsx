import { Suspense } from "react";
import JobsPage from "./jobs/page";

export default function HrDashboard() {
	return (
		<Suspense>
			<JobsPage/>
		</Suspense>
	);
}
