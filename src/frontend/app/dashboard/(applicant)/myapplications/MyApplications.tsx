"use client";
import { useSearchParams } from "next/navigation";
import { fakeApplications } from "@/utils/applications";
import PageHeader from "@/components/dashboard/PageHeader";
import AppRow from "@/components/dashboard/applicant/AppRow";
import StatusTabs, {type ApplicationStatus} from "@/components/dashboard/applicant/StatusBar";
import Link from "next/link";

export default function MyApplicationsPage()
{
	const searchParams = useSearchParams();

	const status = searchParams.get("status") || "all";

	const filteredApplications = fakeApplications.filter((application) => {
	switch (status as ApplicationStatus) {
		case "in-progress":
			return application.outcome === "pending";
		case "approved":
			return application.outcome === "approved";
		case "rejected":
			return application.outcome === "rejected";
		default:
			return true;
	} });

	return (
	<div className="flex h-full min-h-0 flex-col">
		<PageHeader title="My applications"/>
		<div className="mb-6">
			<StatusTabs/>
		</div>

		<div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-2">
		{filteredApplications.length > 0 ? ( filteredApplications.map((application) => (
			<AppRow key={application.id} application={application} />))
		) : (
			<div className="flex flex-col items-center justify-center py-16 text-center">
				<h2 className="text-xl font-semibold text-[#1A1A1A]">No applications found</h2>

				<p className="mt-2 text-sm text-[#1A1A1A]/60">
					You don't have any applications in this category yet.
				</p>

				<Link className="mt-5 rounded-xl bg-[#1A1A1A] px-5 py-3 text-sm font-medium text-white"
				href="/dashboard">Browse jobs</Link>
			</div> )}
		</div>
	</div>
	);
}