import { Suspense } from "react";
import ManageJobsPage from "@/components/dashboard/hr/JobPostingsManager";

export default function HrDashboard() {
	return (
		<Suspense fallback={<p className="text-sm text-[#1A1A1A]/60">Loading job postings...</p>}>
			<ManageJobsPage />
		</Suspense>
	);
}
