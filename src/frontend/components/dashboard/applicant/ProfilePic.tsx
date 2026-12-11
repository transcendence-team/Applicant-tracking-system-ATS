"use client"
import { useCurrentUser, getInitials } from "@/utils/UserContext";

export default function PhotoPic() {
	const { user } = useCurrentUser();

	return (
		<section className="p-6 rounded-[20px] border border-[#D9D9D9]">
			<h2 className="text-xl font-semibold mb-4">Profile photo</h2>
			<div className="flex items-center gap-5">
				<div className="w-20 h-20 rounded-full bg-[#EDEDED] flex items-center justify-center text-2xl font-semibold">
					{getInitials(user)}
				</div>
				<div className="flex flex-col items-start gap-2">
					{/*photo endpoints*/}
					<button type="button" disabled title="Not available yet" className="h-6 px-4 rounded-[10px] bg-[#1A1A1A] text-white text-xs font-medium disabled:opacity-40 disabled:cursor-not-allowed">
						Upload
					</button>
					<button type="button" disabled title="Not available yet" className="text-sm text-red-600 disabled:opacity-40 disabled:cursor-not-allowed">
						Delete
					</button>
				</div>
			</div>
		</section>
	);
}