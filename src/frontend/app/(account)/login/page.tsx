"use client";
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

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
			setError("42 authentication was cancelled or denied.");
			return;
		}

		if (!code) return;

		oauthHandled.current = true;
		window.history.replaceState({}, "", "/login");
		setLoading(true);
		setError("");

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
				document.cookie = `token=${data.accessToken}; path=/; max-age=${data.expiresIn ?? 7200}; SameSite=Lax; Secure`;
				router.push("/dashboard");
			})
			.catch(() => {
				setError("Something went wrong with 42 login. Please try again.");
				setLoading(false);
			});
	}, [router]);

	async function HandleSubmit(e: SubmitEvent<HTMLFormElement>) {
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
			document.cookie = `token=${data.accessToken}; path=/; max-age=${data.expiresIn ?? 7200}; SameSite=Lax; Secure`;

			router.push("/dashboard");
		} catch {
			setError("Something went wrong. Please try again.");
			setLoading(false);
		}
	}

	async function Handle42Login() {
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
			<form className="flex flex-col gap-6" onSubmit={HandleSubmit}>
				<h1 className="text-4xl text-center font-bold">Welcome Back!</h1>
				<input
					className="w-full h-14 rounded-[20px] bg-[#EEEEEE] px-6"
					placeholder="Email"
					type="email"
					value={email}
					onChange={(e) => setEmail(e.target.value)}
				/>
				<input
					className="w-full h-14 rounded-[20px] bg-[#EEEEEE] px-6"
					placeholder="Password"
					type="password"
					value={password}
					onChange={(e) => setPassword(e.target.value)}
				/>
				<Link className="text-right text-sm" href="/forgot-password">
					Forget Password?
				</Link>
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
				onClick={Handle42Login}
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
