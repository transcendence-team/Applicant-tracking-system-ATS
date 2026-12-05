"use client";
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setToken } from "@/utils/api";

export default function Login() {
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState("");
	const [message, setMessage] = useState("");
	const [unverified, setUnverified] = useState(false);
	const [resending, setResending] = useState(false);
	const [loading, setLoading] = useState(false);

	const router = useRouter();
	const paramsHandled = useRef(false);

	useEffect(() => {
		if (paramsHandled.current) return;

		const params = new URLSearchParams(window.location.search);
		const verifyToken = params.get("verifyToken");
		const reset = params.get("reset");
		const registered = params.get("registered");
		const code = params.get("code");
		const oauthError = params.get("error");

		if (verifyToken) {
			paramsHandled.current = true;
			window.history.replaceState({}, "", "/login");

			void (async () => {
				await Promise.resolve();
				setLoading(true);
				setError("");
				setMessage("");

				try {
					const res = await fetch("/api/auth/verify-email", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ token: verifyToken }),
					});
					if (!res.ok) {
						const data = await res.json().catch(() => null);
						setError(data?.message ?? "Verification link is invalid or expired.");
						setUnverified(true);
					} else {
						setMessage("Email confirmed! You can now log in.");
					}
				} catch {
					setError("Could not verify email. Please try again.");
				} finally {
					setLoading(false);
				}
			})();
			return;
		}

		if (reset === "success") {
			paramsHandled.current = true;
			window.history.replaceState({}, "", "/login");
			void Promise.resolve().then(() => {
				setMessage("Password reset successfully! You can now log in.");
			});
			return;
		}

		if (registered === "true") {
			paramsHandled.current = true;
			window.history.replaceState({}, "", "/login");
			void Promise.resolve().then(() => {
				setMessage("Account created! Please check your email to confirm your account.");
			});
			return;
		}

		if (oauthError) {
			paramsHandled.current = true;
			window.history.replaceState({}, "", "/login");
			void Promise.resolve().then(() => {
				setError("42 authentication was cancelled or denied.");
			});
			return;
		}

		if (!code) return;

		paramsHandled.current = true;
		window.history.replaceState({}, "", "/login");

		void (async () => {
			await Promise.resolve();
			setLoading(true);
			setError("");

			try {
				const res = await fetch("/api/auth/oauth/42", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ code }),
				});
				const data = await res.json();
				if (!res.ok) {
					setError(data?.message ?? "42 login failed");
					setLoading(false);
					return;
				}
				setToken(data.accessToken, data.expiresIn ?? 7200);
				router.push("/dashboard");
			} catch {
				setError("Something went wrong with 42 login. Please try again.");
				setLoading(false);
			}
		})();
	}, [router]);

	async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
		e.preventDefault();
		setLoading(true);
		setError("");
		setMessage("");
		setUnverified(false);

		try {
			const res = await fetch("/api/auth/login", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email, password }),
			});

			if (!res.ok) {
				const data = await res.json();
				setError(data?.message ?? "Login failed");
				if (data?.error === "EMAIL_NOT_VERIFIED") {
					setUnverified(true);
				}
				setLoading(false);
				return;
			}

			const data = await res.json();
			setToken(data.accessToken, data.expiresIn ?? 7200);

			router.push("/dashboard");
		} catch {
			setError("Something went wrong. Please try again.");
			setLoading(false);
		}
	}

	async function handleResendVerification() {
		if (!email.trim()) {
			setError("Please enter your email address above to resend the confirmation link.");
			return;
		}
		setResending(true);
		setError("");
		setMessage("");

		try {
			const res = await fetch("/api/auth/resend-verification", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email }),
			});

			if (!res.ok) {
				const data = await res.json().catch(() => null);
				setError(data?.message ?? "Could not resend verification email.");
			} else {
				setMessage("Verification email sent! Please check your inbox.");
				setUnverified(false);
			}
		} catch {
			setError("Something went wrong. Please try again.");
		} finally {
			setResending(false);
		}
	}

	async function handle42Login() {
		setLoading(true);
		setError("");

		try {
			const res = await fetch("/api/auth/oauth/42");
			const data = await res.json();

			if (!res.ok || !data?.url) {
				setError(data?.message ?? "Could not start 42 login");
				setLoading(false);
				return;
			}

			window.location.href = data.url;
		} catch {
			setError("Something went wrong. Please try again.");
			setLoading(false);
		}
	}

	return (
		<div className="w-full max-w-[440px]">
			<form className="flex flex-col gap-6" onSubmit={handleSubmit}>
				<h1 className="text-4xl text-center font-bold">Welcome Back!</h1>
				<input
					className="w-full h-14 rounded-[20px] bg-[#EEEEEE] px-6"
					placeholder="Email"
					type="email"
					required
					value={email}
					onChange={(e) => setEmail(e.target.value)}
				/>
				<input
					className="w-full h-14 rounded-[20px] bg-[#EEEEEE] px-6"
					placeholder="Password"
					type="password"
					required
					value={password}
					onChange={(e) => setPassword(e.target.value)}
				/>
				<Link className="text-right text-sm" href="/forgot-password">
					Forgot Password?
				</Link>
				<button
					className="w-full h-14 rounded-[20px] bg-[#1A1A1A] text-white font-semibold text-xl cursor-pointer hover:bg-black disabled:opacity-50"
					type="submit"
					disabled={loading}
				>
					{loading ? "Signing in..." : "Login"}
				</button>
				{message && <p className="text-green-600 text-center">{message}</p>}
				{error && <p className="text-red-600 text-center">{error}</p>}
				{unverified && (
					<button
						type="button"
						onClick={handleResendVerification}
						disabled={resending}
						className="text-sm font-semibold underline text-center cursor-pointer disabled:opacity-50"
					>
						{resending ? "Sending..." : "Resend verification email"}
					</button>
				)}
			</form>

			<div className="flex items-center gap-4 my-5">
				<div className="flex-1 h-px bg-gray-300" />
				<span className="text-sm text-gray-500">or</span>
				<div className="flex-1 h-px bg-gray-300" />
			</div>

			<button
				type="button"
				onClick={handle42Login}
				disabled={loading}
				className="w-full h-14 rounded-[20px] border-2 border-[#1A1A1A] bg-white text-[#1A1A1A] font-semibold text-xl cursor-pointer hover:bg-[#F5F5F5] disabled:opacity-50 flex items-center justify-center gap-3"
			>
				<span>Continue with</span>
				<span className="font-black tracking-tight">42</span>
			</button>

			<p className="text-center mt-6">
				You don&apos;t have an account yet?{" "}
				<Link href="/register" className="font-bold">
					Register
				</Link>
			</p>
		</div>
	);
}
