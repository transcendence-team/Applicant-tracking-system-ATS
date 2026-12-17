"use client"
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authFetch } from "@/utils/auth";
import type { UserRole } from "@/utils/roles";
import { useCurrentUser, type CurrentUser } from "@/utils/UserContext";
import Input from "@/components/ui/Input";
import Button from "@/components/ui/Button";

function toForm(user: CurrentUser | null) {
	return {
		firstName: user?.firstName ?? "",
		lastName: user?.lastName ?? "",
		phone: user?.phone ?? "",
		location: user?.location ?? "",
		department: user?.department ?? "",
		jobTitle: user?.jobTitle ?? "",
		linkedinUrl: user?.linkedinUrl ?? "",
		githubUrl: user?.githubUrl ?? "",
		portfolioUrl: user?.portfolioUrl ?? "",
		bio: user?.bio ?? "",
	};
}

export default function ProfileForm({ initialRole }: { initialRole?: UserRole }) {
	const router = useRouter();
	const { user, setUser } = useCurrentUser();
	const effectiveRole = user?.role ?? initialRole;
	const isStaff = effectiveRole === "ROLE_HR" || effectiveRole === "ROLE_ADMIN";
	const [form, setForm] = useState(() => toForm(user));
	const [formUser, setFormUser] = useState(user);
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState("");

	if (formUser !== user) {
		setFormUser(user);
		setForm(toForm(user));
	}

	const changed = JSON.stringify(form) !== JSON.stringify(toForm(user));

	function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
		setForm({ ...form, [e.target.name]: e.target.value });
		setMessage("");
	}

	const field = (name: keyof typeof form) => ({ name, value: form[name], onChange: handleChange });

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		setSaving(true);
		try {
			const { department, githubUrl, portfolioUrl, ...commonFields } = form;
			const payload = isStaff
				? { ...commonFields, department }
				: { ...commonFields, githubUrl, portfolioUrl };

			const res = await authFetch("/api/auth/me", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});
			if (!res.ok) {
				const err = await res.json().catch(() => null);
				setMessage(err?.message ?? "Could not save your changes.");
				return;
			}
			setUser(await res.json());
			router.refresh();
			setMessage("Changes saved.");
		} catch {
			setMessage("Could not save your changes.");
		} finally {
			setSaving(false);
		}
	}

	return (
		<form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
			<Input label="First name" required {...field("firstName")} />
			<Input label="Email" name="email" value={user?.email ?? ""} readOnly disabled />
			<Input label="Last name" required {...field("lastName")} />
			<Input label="Phone number" {...field("phone")} />
			<Input label="Location" {...field("location")} />
			<Input label="LinkedIn URL" {...field("linkedinUrl")} />
			{isStaff ? (
				<Input label="Department" {...field("department")} />
			) : (
				<>
					<Input label="GitHub URL" {...field("githubUrl")} />
					<Input label="Portfolio URL" {...field("portfolioUrl")} />
				</>
			)}
			<Input label="Job title" {...field("jobTitle")} />

			<div className="md:col-span-2 flex flex-col gap-1">
				<label htmlFor="bio" className="text-base font-semibold">Bio</label>
				<textarea
					id="bio"
					rows={6}
					className="p-4 rounded-[14px] bg-primary-light text-lg outline-none focus:ring-2 focus:ring-primary"
					{...field("bio")}
				/>
			</div>

			<div className="md:col-span-2 flex items-center gap-4">
				<Button type="submit" disabled={saving || !changed}>
					{saving ? "Saving..." : "Save changes"}
				</Button>
				{message && <p className="text-sm">{message}</p>}
			</div>
		</form>
	);
}
