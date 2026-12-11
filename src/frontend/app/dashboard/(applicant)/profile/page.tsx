import type { Metadata } from "next";
import PageHeader from "@/components/dashboard/PageHeader";
import ProfilePic from "@/components/dashboard/applicant/ProfilePic";
import ResumeSection from "@/components/dashboard/applicant/ResumeSection";
import ProfileForm from "@/components/dashboard/applicant/ProfileForm";
import { getServerResumes } from "@/utils/serverFetch";

export const metadata: Metadata = {
	title: "Profile",
};

export default async function ProfilePage()
{
	const { resumes, error } = await getServerResumes();
	const latestResume = [...resumes].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))[0] ?? null;

	return (
		<>
			<PageHeader title="Profile" />
			<div className="flex flex-col gap-6">
				<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
					<ProfilePic />
					<ResumeSection initialResume={latestResume} initialError={error} />
				</div>
				<ProfileForm />
			</div>
		</>
	);
}