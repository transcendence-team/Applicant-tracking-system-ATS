"use client";
import { useEffect, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function ResetPassword() {
	const [token, setToken] = useState("");
	const [tokenChecked, setTokenChecked] = useState(false);
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");

	const router = useRouter();

	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const urlToken = params.get("token") ?? "";
		void Promise.resolve().then(() => {
			setToken(urlToken);
			setTokenChecked(true);
		});
	}, []);

	async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
		e.preventDefault();
		setError("");

		if (newPassword.length < 6) {
			setError("Password must be at least 6 characters.");
			return;
		}

		if (newPassword !== confirmPassword) {
			setError("Passwords do not match.");
			return;
		}

		setLoading(true);

		try {
			const res = await fetch("/api/auth/reset-password", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ token, newPassword }),
			});

			if (!res.ok) {
				const data = await res.json();
				setError(data?.message ?? "Reset link is invalid or expired.");
				setLoading(false);
				return;
			}

			router.push("/login?reset=success");
		} catch {
			setError("Something went wrong. Please try again.");
			setLoading(false);
		}
	}

	if (tokenChecked && !token) {
		return (
			<div className="w-full max-w-[440px] flex flex-col gap-6 text-center">
				<h1 className="text-4xl font-bold">Invalid Link</h1>
				<p className="text-red-600">This password reset link is missing or invalid.</p>
				<Link
					href="/forgot-password"
					className="w-full h-14 rounded-[20px] bg-[#1A1A1A] text-white font-semibold text-xl flex items-center justify-center hover:bg-black"
				>
					Request a New Link
				</Link>
			</div>
		);
	}

	return (
		<div className="w-full max-w-[440px]">
			<form className="flex flex-col gap-6" onSubmit={handleSubmit}>
				<h1 className="text-4xl text-center font-bold">New Password</h1>
				<input
					className="w-full h-14 rounded-[20px] bg-[#EEEEEE] px-6"
					placeholder="New Password"
					type="password"
					autoComplete="new-password"
					required
					value={newPassword}
					onChange={(e) => setNewPassword(e.target.value)}
				/>
				<input
					className="w-full h-14 rounded-[20px] bg-[#EEEEEE] px-6"
					placeholder="Confirm Password"
					type="password"
					autoComplete="new-password"
					required
					value={confirmPassword}
					onChange={(e) => setConfirmPassword(e.target.value)}
				/>
				<button
					className="w-full h-14 rounded-[20px] bg-[#1A1A1A] text-white font-semibold text-xl cursor-pointer hover:bg-black disabled:opacity-50"
					type="submit"
					disabled={loading}
				>
					{loading ? "Updating..." : "Reset Password"}
				</button>
				{error && <p className="text-red-600 text-center">{error}</p>}
			</form>

			<p className="text-center mt-6">
				<Link href="/login" className="font-bold">
					Back to Login
				</Link>
			</p>
		</div>
	);
}
