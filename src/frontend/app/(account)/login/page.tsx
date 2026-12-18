"use client";
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import LegalLinks from "@/components/legal/LegalLinks";

export default function Login() {
	const searchParams = useSearchParams();
	const verifyToken = searchParams.get("verifyToken");
	const reset = searchParams.get("reset");
	const registered = searchParams.get("registered");
	const code = searchParams.get("code");
	const oauthError = searchParams.get("error");

	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState(() => oauthError ? "42 authentication was cancelled or denied." : "");
	const [message, setMessage] = useState(() => {
		if (reset === "success") return "Password reset successfully! You can now log in.";
		if (registered === "true") return "Account created! You can log in now — check your inbox if you'd like to confirm your email.";
		return "";
	});
	const [unverified, setUnverified] = useState(false);
	const [resending, setResending] = useState(false);
	const [loading, setLoading] = useState(Boolean(verifyToken || code));

	const router = useRouter();
	const paramsHandled = useRef(false);

	useEffect(() => {
		if (paramsHandled.current) return;

		if (verifyToken) {
			paramsHandled.current = true;
			window.history.replaceState({}, "", "/login");

			fetch("/api/auth/verify-email", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ token: verifyToken }),
			})
				.then(async (res) => {
					if (!res.ok) {
						const data = await res.json();
						setError(data?.message ?? "Verification link is invalid or expired.");
						setUnverified(true);
					} else {
						const hasSession = document.cookie
							.split(";")
							.some((c) => c.trim().startsWith("token="));
						if (hasSession) {
							setMessage("Email confirmed! Returning to dashboard...");
							setTimeout(() => router.push("/dashboard"), 1200);
						} else {
							setMessage("Email confirmed! You can now log in.");
						}
					}
					setLoading(false);
				})
				.catch(() => {
					setError("Could not verify email. Please try again.");
					setLoading(false);
				});
			return;
		}

		if (reset === "success") {
			paramsHandled.current = true;
			window.history.replaceState({}, "", "/login");
			return;
		}

		if (registered === "true") {
			paramsHandled.current = true;
			window.history.replaceState({}, "", "/login");
			return;
		}

		if (oauthError) {
			paramsHandled.current = true;
			window.history.replaceState({}, "", "/login");
			return;
		}

		if (!code) return;

		paramsHandled.current = true;
		window.history.replaceState({}, "", "/login");

		fetch("/api/auth/oauth/42", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ code }),
		})
			.then(async (res) => {
				const data = await res.json();
				if (!res.ok) {
					setError(data?.message ?? "42 login failed");
					setLoading(false);
					return;
				}
				document.cookie = `token=${data.accessToken}; path=/; max-age=${data.expiresIn ?? 900}; SameSite=Lax; Secure`;
				router.push("/dashboard");
			})
			.catch(() => {
				setError("Something went wrong with 42 login. Please try again.");
				setLoading(false);
			});
	}, [router, verifyToken, reset, registered, code, oauthError]);

	async function HandleSubmit(e: SubmitEvent<HTMLFormElement>) {
		e.preventDefault();
		if (!email.trim() || !password) {
			setError("Email and password are required.");
			setMessage("");
			setUnverified(false);
			return;
		}
		setLoading(true);
		setError("");
		setMessage("");
		setUnverified(false);

		try {
			const res = await fetch("/api/auth/login", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email: email.trim(), password }),
			});

			if (!res.ok) {
				const data = await res.json();
				setError(data?.message ?? "Login failed");
				setLoading(false);
				return;
			}

			const data = await res.json();
			document.cookie = `token=${data.accessToken}; path=/; max-age=${data.expiresIn ?? 900}; SameSite=Lax; Secure`;

			router.push("/dashboard");
		} catch {
			setError("Something went wrong. Please try again.");
			setLoading(false);
		}
	}

	async function HandleResendVerification() {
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
				const data = await res.json();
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

	useEffect(() => {
		function handlePageShow(event: PageTransitionEvent) {
			if (event.persisted) {
				setLoading(false);
			}
		}
		window.addEventListener("pageshow", handlePageShow);
		return () => window.removeEventListener("pageshow", handlePageShow);
	}, []);

	async function Handle42Login() {
		setLoading(true);
		setError("");

		try {
			const res = await fetch("/api/auth/oauth/42");
			const data = await res.json().catch(() => null);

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
			<form className="flex flex-col gap-6" onSubmit={HandleSubmit}>
				<h1 className="text-4xl text-center font-bold">Welcome Back!</h1>
				<input
					className="w-full h-14 rounded-[20px] bg-primary-light px-6 focus:outline-2"
					placeholder="Email"
					type="email"
					required
					value={email}
					onChange={(e) => setEmail(e.target.value)}
				/>
				<input
					className="w-full h-14 rounded-[20px] bg-primary-light px-6 focus:outline-2"
					placeholder="Password"
					type="password"
					required
					value={password}
					onChange={(e) => setPassword(e.target.value)}
				/>
				<Link className="text-primary hover:underline text-right text-sm" href="/forgot-password">
					Forget Password?
				</Link>
				<button
					className="w-full h-14 rounded-[20px] primary-action font-semibold text-xl cursor-pointer"
					type="submit"
					disabled={loading}
				>
					{loading ? "Signing in..." : "Login"}
				</button>
				{message && <p className="text-emerald-700 text-center">{message}</p>}
				{error && <p className="text-red-600 text-center">{error}</p>}
				{unverified && (
					<button
						type="button"
						onClick={HandleResendVerification}
						disabled={resending}
						className="text-sm font-semibold underline text-primary text-center cursor-pointer disabled:opacity-50"
					>
						{resending ? "Sending..." : "Resend verification email"}
					</button>
				)}
			</form>

			<div className="flex items-center gap-4 my-5">
				<div className="flex-1 h-px bg-primary/20" />
				<span className="text-sm text-primary-dark/75">or</span>
				<div className="flex-1 h-px bg-primary/20" />
			</div>

			<button
				type="button"
				onClick={Handle42Login}
				disabled={loading}
				className="w-full h-14 rounded-[20px] border-2 border-primary bg-white text-primary font-semibold text-xl cursor-pointer hover:bg-primary-light disabled:opacity-50 flex items-center justify-center gap-3"
			>
				<span>Continue with</span>
				<span className="font-black tracking-tight">42</span>
			</button>

			<p className="text-center mt-6">
				You don&apos;t have an account yet?{" "}
				<Link href="/register" className="text-primary hover:underline font-bold">
					Register
				</Link>
			</p>
			<LegalLinks className="justify-center mt-6" />
		</div>
	);
}
