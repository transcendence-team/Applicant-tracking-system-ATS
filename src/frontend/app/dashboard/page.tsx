import type { Metadata } from "next";
import { getServerSession } from "@/utils/serverFetch";
import ApplicantDashboard from "./(applicant)/ApplicantDashboard";
import AdminDashboard from "./(admin)/adminDashboard";
import JobPostings from "@/components/dashboard/hr/JobPostingsManager";

export async function generateMetadata(): Promise<Metadata> {
	const { role } = await getServerSession();
	if (role === "ROLE_ADMIN") return { title: "Admin Dashboard" };
	if (role === "ROLE_HR") return { title: "Job Postings" };
	return { title: "Browse Jobs" };
}

export default async function Dashboard() {
	const { role } = await getServerSession();

	if (role === "ROLE_ADMIN") return <AdminDashboard />;

	if (role === "ROLE_HR") return <JobPostings />;

	return <ApplicantDashboard />;
}
