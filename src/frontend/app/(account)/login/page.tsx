"use client";
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setToken } from "@/utils/api";

export default function Login() {
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState("");
	const [loading, setLoading] = useState(false);

	const router = useRouter();
	const oauthHandled = useRef(false);

	useEffect(() => {
		if (oauthHandled.current) return;

		const params = new URLSearchParams(window.location.search);
		const code = params.get("code");
		const oauthError = params.get("error");

		if (oauthError) {
			oauthHandled.current = true;
			window.history.replaceState({}, "", "/login");
			void Promise.resolve().then(() => {
				setError("42 authentication was cancelled or denied.");
			});
			return;
		}

		if (!code) return;

		oauthHandled.current = true;
		window.history.replaceState({}, "", "/login");

		let cancelled = false;
		void (async () => {
			await Promise.resolve();
			if (cancelled) return;
			setLoading(true);
			setError("");

			try {
				const res = await fetch("/api/auth/oauth/42", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ code }),
				});
				const data = await res.json();
				if (cancelled) return;
				if (!res.ok) {
					setError(data?.message ?? "42 login failed");
					setLoading(false);
					return;
				}
				setToken(data.accessToken, data.expiresIn ?? 7200);
				router.push("/dashboard");
			} catch {
				if (!cancelled) {
					setError("Something went wrong with 42 login. Please try again.");
					setLoading(false);
				}
			}
		})();

		return () => {
			cancelled = true;
		};
	}, [router]);

	async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
		e.preventDefault();
		setLoading(true);
		setError("");

		try {
			const res = await fetch("/api/auth/login", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email, password }),
			});

			if (!res.ok) {
				const data = await res.json();
				setError(data?.message ?? "Login failed");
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
				<button
					className="w-full h-14 rounded-[20px] bg-[#1A1A1A] text-white font-semibold text-xl cursor-pointer hover:bg-black disabled:opacity-50"
					type="submit"
					disabled={loading}
				>
					{loading ? "Signing in..." : "Login"}
				</button>
				{error && <p className="text-red-600 text-center">{error}</p>}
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
