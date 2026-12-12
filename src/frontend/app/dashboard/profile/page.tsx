import type { Metadata } from "next";
import PageHeader from "@/components/dashboard/PageHeader";
import ProfilePic from "@/components/dashboard/applicant/ProfilePic";
import ResumeSection from "@/components/dashboard/applicant/ResumeSection";
import ProfileForm from "@/components/dashboard/applicant/ProfileForm";
import { getServerResumes, getServerSession } from "@/utils/serverFetch";

export const metadata: Metadata = {
	title: "Profile",
};

export default async function ProfilePage() {
	const { role } = await getServerSession();
	const isApplicant = role === "ROLE_APPLICANT";

	let latestResume = null;
	let resumeError = "";

	if (isApplicant) {
		const { resumes, error } = await getServerResumes();
		latestResume = [...resumes].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))[0] ?? null;
		resumeError = error;
	}

	return (
		<>
			<PageHeader title="Profile" />
			<div className="flex flex-col gap-6">
				{isApplicant ? (
					<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
						<ProfilePic />
						<ResumeSection initialResume={latestResume} initialError={resumeError} />
					</div>
				) : (
					<ProfilePic />
				)}
				<ProfileForm initialRole={role} />
			</div>
		</>
	);
}
