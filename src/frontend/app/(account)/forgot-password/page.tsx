"use client";
import { useState, type SubmitEvent } from "react";
import Link from "next/link";

export default function ForgotPassword() {
	const [email, setEmail] = useState("");
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [message, setMessage] = useState("");

	async function HandleSubmit(e: SubmitEvent<HTMLFormElement>) {
		e.preventDefault();
		setLoading(true);
		setError("");
		setMessage("");

		try {
			const res = await fetch("/api/auth/forgot-password", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email }),
			});

			if (!res.ok) {
				const data = await res.json();
				setError(data?.message ?? "Request failed");
				setLoading(false);
				return;
			}

			setMessage("If an account exists for this email, a password reset link has been sent.");
			setLoading(false);
		} catch {
			setError("Something went wrong. Please try again.");
			setLoading(false);
		}
	}

	return (
		<div className="w-full max-w-[440px]">
			<form className="flex flex-col gap-6" onSubmit={HandleSubmit}>
				<h1 className="text-4xl text-center font-bold">Reset Password</h1>
				<p className="text-center text-sm text-primary-dark/75">
					Enter your email address and we&apos;ll send you a link to reset your password.
				</p>
				<input
					className="w-full h-14 rounded-[20px] bg-primary-light px-6 focus:outline-2"
					placeholder="Email"
					type="email"
					required
					value={email}
					onChange={(e) => setEmail(e.target.value)}
				/>
				<button
					className="w-full h-14 rounded-[20px] primary-action font-semibold text-xl cursor-pointer"
					type="submit"
					disabled={loading}
				>
					{loading ? "Sending..." : "Send Reset Link"}
				</button>
				{message && <p className="text-emerald-700 text-center">{message}</p>}
				{error && <p className="text-red-600 text-center">{error}</p>}
			</form>

			<p className="text-center mt-6">
				Remember your password?{" "}
				<Link href="/login" className="text-primary hover:underline font-bold">
					Login
				</Link>
			</p>
		</div>
	);
}
