import type { Metadata } from "next";
import { getServerSession } from "@/utils/serverFetch";
import ApplicantDashboard from "./(applicant)/ApplicantDashboard";
import HrDashboard from "./(hr)/HrDashboard";
import AdminDashboard from "./(admin)/AdminDashboard";

export async function generateMetadata(): Promise<Metadata> {
	const { role } = await getServerSession();
	if (role === "ROLE_ADMIN") return { title: "Admin Dashboard" };
	if (role === "ROLE_HR") return { title: "HR Dashboard" };
	return { title: "Browse Jobs" };
}

export default async function Dashboard() {
	const { role } = await getServerSession();

	if (role === "ROLE_ADMIN")
		return <AdminDashboard/>;
	else if (role === "ROLE_HR")
		return <HrDashboard />;

	return <ApplicantDashboard />;
}
