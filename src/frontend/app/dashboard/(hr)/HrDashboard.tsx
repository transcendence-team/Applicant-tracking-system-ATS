import PageHeader from "@/components/dashboard/PageHeader";

export default async function HrDashboard({ isAdmin = false }: { isAdmin?: boolean }) {
	return (
		<div className="h-full flex flex-col">
			<PageHeader
				title={isAdmin ? "Admin Dashboard" : "HR Dashboard"}
				subtitle={
					isAdmin
						? "Recruiting overview and platform administration"
						: "Recruiting overview and active job postings"
				}
			/>
		</div>
	);
}
