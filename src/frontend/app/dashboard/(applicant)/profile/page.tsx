import PageHeader from "@/components/dashboard/PageHeader";
import ProfilePic from "@/components/dashboard/applicant/ProfilePic";
import ResumeSection from "@/components/dashboard/applicant/ResumeSection";
import ProfileForm from "@/components/dashboard/applicant/ProfileForm";

export default function ProfilePage()
{
	return (
		<>
			<PageHeader title="Profile" />
			<div className="flex flex-col gap-6">
				<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
					<ProfilePic />
					<ResumeSection />
				</div>
				<ProfileForm />
			</div>
		</>
	);
}