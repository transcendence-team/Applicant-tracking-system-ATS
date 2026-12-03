"use client";
import { useEffect, useState, type FormEvent } from "react";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import {
	ApiError,
	apiFetch,
	formatRoleLabel,
	userDisplayName,
	userInitials,
	type UserProfile,
} from "@/utils/api";

const inputClass =
	"w-full h-11 rounded-[12px] bg-[#F5F5F5] border border-transparent focus:border-[#1A1A1A] focus:bg-white px-4 text-sm outline-none transition-colors";

export default function ProfilePage() {
	const { user, loading, setUser } = useAuth();

	const [firstName, setFirstName] = useState("");
	const [lastName, setLastName] = useState("");
	const [phone, setPhone] = useState("");
	const [location, setLocation] = useState("");
	const [jobTitle, setJobTitle] = useState("");
	const [department, setDepartment] = useState("");
	const [linkedinUrl, setLinkedinUrl] = useState("");
	const [githubUrl, setGithubUrl] = useState("");
	const [portfolioUrl, setPortfolioUrl] = useState("");
	const [bio, setBio] = useState("");

	const [saving, setSaving] = useState(false);
	const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

	useEffect(() => {
		if (!user) return;
		setFirstName(user.firstName ?? "");
		setLastName(user.lastName ?? "");
		setPhone(user.phone ?? "");
		setLocation(user.location ?? "");
		setJobTitle(user.jobTitle ?? "");
		setDepartment(user.department ?? "");
		setLinkedinUrl(user.linkedinUrl ?? "");
		setGithubUrl(user.githubUrl ?? "");
		setPortfolioUrl(user.portfolioUrl ?? "");
		setBio(user.bio ?? "");
	}, [user]);

	async function handleSave(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setSaving(true);
		setFeedback(null);

		try {
			const updated = await apiFetch<UserProfile>("/api/auth/me", {
				method: "PATCH",
				body: JSON.stringify({
					firstName,
					lastName,
					phone,
					location,
					jobTitle,
					department,
					linkedinUrl,
					githubUrl,
					portfolioUrl,
					bio,
				}),
			});
			setUser(updated);
			setFeedback({ kind: "ok", text: "Profile updated successfully." });
		} catch (err) {
			setFeedback({
				kind: "err",
				text: err instanceof ApiError ? err.message : "Could not update profile.",
			});
		} finally {
			setSaving(false);
		}
	}

	if (loading && !user) {
		return (
			<div>
				<PageHeader title="Profile" subtitle="Loading your profile..." />
			</div>
		);
	}

	return (
		<div className="max-w-4xl">
			<PageHeader
				title="Profile"
				subtitle="Manage your personal details, professional links, and bio"
			/>

			{user && (
				<div className="mb-8 p-6 rounded-[24px] bg-[#F5F5F5] flex flex-wrap items-center justify-between gap-4">
					<div className="flex items-center gap-4">
						<div className="w-16 h-16 rounded-full bg-[#1A1A1A] text-white text-xl font-bold flex items-center justify-center shrink-0">
							{userInitials(user)}
						</div>
						<div>
							<div className="flex flex-wrap items-center gap-2">
								<h2 className="text-xl font-bold text-[#1A1A1A]">
									{userDisplayName(user)}
								</h2>
								<span className="px-2.5 py-0.5 rounded-full bg-[#1A1A1A] text-white text-xs font-medium">
									{formatRoleLabel(user.role)}
								</span>
							</div>
							<p className="text-sm text-[#1A1A1A]/70">{user.email}</p>
							<p className="text-xs text-[#1A1A1A]/55 mt-1">
								Joined {new Date(user.createdAt).toLocaleDateString()}
								{user.lastLoginAt &&
									` · Last login ${new Date(user.lastLoginAt).toLocaleString()}`}
							</p>
						</div>
					</div>

					<div className="flex flex-wrap gap-2">
						{user.linkedinUrl && (
							<a
								href={user.linkedinUrl}
								target="_blank"
								rel="noreferrer"
								className="px-3 py-1.5 rounded-[10px] bg-white text-xs font-medium hover:bg-[#E5E5E5]"
							>
								LinkedIn ↗
							</a>
						)}
						{user.githubUrl && (
							<a
								href={user.githubUrl}
								target="_blank"
								rel="noreferrer"
								className="px-3 py-1.5 rounded-[10px] bg-white text-xs font-medium hover:bg-[#E5E5E5]"
							>
								GitHub ↗
							</a>
						)}
						{user.portfolioUrl && (
							<a
								href={user.portfolioUrl}
								target="_blank"
								rel="noreferrer"
								className="px-3 py-1.5 rounded-[10px] bg-white text-xs font-medium hover:bg-[#E5E5E5]"
							>
								Portfolio ↗
							</a>
						)}
					</div>
				</div>
			)}

			<form onSubmit={handleSave} className="space-y-6">
				<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
					<div>
						<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
							First name
						</label>
						<input
							type="text"
							maxLength={100}
							value={firstName}
							onChange={(e) => setFirstName(e.target.value)}
							placeholder="First name"
							className={inputClass}
						/>
					</div>
					<div>
						<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
							Last name
						</label>
						<input
							type="text"
							maxLength={100}
							value={lastName}
							onChange={(e) => setLastName(e.target.value)}
							placeholder="Last name"
							className={inputClass}
						/>
					</div>
					<div>
						<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
							Phone
						</label>
						<input
							type="tel"
							maxLength={50}
							value={phone}
							onChange={(e) => setPhone(e.target.value)}
							placeholder="+212 600 000 000"
							className={inputClass}
						/>
					</div>
					<div>
						<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
							Location
						</label>
						<input
							type="text"
							maxLength={150}
							value={location}
							onChange={(e) => setLocation(e.target.value)}
							placeholder="Casablanca, Morocco"
							className={inputClass}
						/>
					</div>
					<div>
						<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
							Headline / Job title
						</label>
						<input
							type="text"
							maxLength={100}
							value={jobTitle}
							onChange={(e) => setJobTitle(e.target.value)}
							placeholder="Full-Stack Software Engineer"
							className={inputClass}
						/>
					</div>
					<div>
						<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
							Department / Field
						</label>
						<input
							type="text"
							maxLength={100}
							value={department}
							onChange={(e) => setDepartment(e.target.value)}
							placeholder="Engineering"
							className={inputClass}
						/>
					</div>
				</div>

				<div className="grid grid-cols-1 md:grid-cols-3 gap-4">
					<div>
						<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
							LinkedIn URL
						</label>
						<input
							type="url"
							maxLength={255}
							value={linkedinUrl}
							onChange={(e) => setLinkedinUrl(e.target.value)}
							placeholder="https://linkedin.com/in/..."
							className={inputClass}
						/>
					</div>
					<div>
						<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
							GitHub URL
						</label>
						<input
							type="url"
							maxLength={255}
							value={githubUrl}
							onChange={(e) => setGithubUrl(e.target.value)}
							placeholder="https://github.com/..."
							className={inputClass}
						/>
					</div>
					<div>
						<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
							Portfolio URL
						</label>
						<input
							type="url"
							maxLength={255}
							value={portfolioUrl}
							onChange={(e) => setPortfolioUrl(e.target.value)}
							placeholder="https://..."
							className={inputClass}
						/>
					</div>
				</div>

				<div>
					<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
						Bio & summary
					</label>
					<textarea
						rows={4}
						value={bio}
						onChange={(e) => setBio(e.target.value)}
						placeholder="Tell recruiters about your background, core technologies, and interests..."
						className="w-full rounded-[14px] bg-[#F5F5F5] border border-transparent focus:border-[#1A1A1A] focus:bg-white p-4 text-sm outline-none transition-colors"
					/>
				</div>

				{feedback && (
					<p
						className={`text-sm font-medium ${
							feedback.kind === "ok" ? "text-emerald-700" : "text-red-600"
						}`}
					>
						{feedback.text}
					</p>
				)}

				<div className="flex justify-end">
					<button
						type="submit"
						disabled={saving}
						className="h-11 px-6 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black disabled:opacity-50 cursor-pointer"
					>
						{saving ? "Saving..." : "Save profile"}
					</button>
				</div>
			</form>
		</div>
	);
}
