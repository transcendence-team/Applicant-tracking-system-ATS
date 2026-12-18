"use client";
import { useEffect, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function Register() {

	const [firstName, setFirstName] = useState("");
	const [lastName, setLastName] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const router = useRouter();

	async function HandleSubmit(e: SubmitEvent<HTMLFormElement>) {
		e.preventDefault();
		setLoading(true);
		setError("");

		try {
			const res = await fetch("/api/auth/register",
				{ method: "POST", headers: {"Content-Type": "application/json"},
				body: JSON.stringify({firstName, lastName, email, password}), });

			if (!res.ok) {
				const data = await res.json();
				setError(data?.message ?? "Register failed");
				setLoading(false);
				return; }

			router.push("/login?registered=true");

		} catch {
			setError("Something went wrong. Please try again.");
			setLoading(false);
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
				<h1 className="text-4xl text-center font-bold">Create Your Account!</h1>
				<div className="flex gap-4">
					<input className="w-full h-14 rounded-[20px] bg-primary-light px-6 focus:outline-2"
						placeholder="First Name" type="text" required
						value={firstName} onChange={(e) => setFirstName(e.target.value)}/>
					<input className="w-full h-14 rounded-[20px] bg-primary-light px-6 focus:outline-2"
						placeholder="Last Name" type="text" required
						value={lastName} onChange={(e) => setLastName(e.target.value)}/>
				</div>
				<input className="w-full h-14 rounded-[20px] bg-primary-light px-6 focus:outline-2"
					placeholder="Email" type="email" required
					value={email} onChange={(e) => setEmail(e.target.value)}/>
				<input className="w-full h-14 rounded-[20px] bg-primary-light px-6 focus:outline-2"
					placeholder="Password" type="password" autoComplete="new-password" required
					value={password} onChange={(e) => setPassword(e.target.value)}/>
				<p className="text-xs text-center">
					By creating an account you agree to our{" "}
					<Link href="/terms" className="text-primary underline">Terms</Link> and{" "}
					<Link href="/privacy" className="text-primary underline">Privacy Policy</Link>.
				</p>
				<button className="w-full h-14 rounded-[20px] primary-action font-semibold text-xl cursor-pointer"
					type="submit" disabled={loading}>Register</button>
				{error && <p className="text-red-600 text-center">{error}</p>}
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

			<p className="text-center mt-6">Already have an account?{" "}
			<Link href="/login" className="text-primary hover:underline font-bold">Login</Link>
			</p>
		</div>
	);
}

// export default function Register() {

// 	const [email, setEmail] = useState("");
// 	const [password, setPassword] = useState("");

// 	const router = useRouter();
// 	const [error, setError] = useState("");
// 	const [loading, setLoading] = useState(false);

// 	async function HandleSubmit(e: SubmitEvent<HTMLFormElement>) {
// 		e.preventDefault();
// 		setLoading(true);
// 		setError("");

// 		try {
// 			const res = await fetch("/api/account/login",
// 				{ method: "POST", headers: {"Content-Type": "application/json"},
// 				body: JSON.stringify({email, password}), });

// 			if (!res.ok) {
// 				const data = await res.json();
// 				setError(data?.message ?? "Login failed");
// 				setLoading(false);
// 				return; }

// 			router.push("/login?registered=true");

// 		} catch {
// 			setError("Something went wrong. Please try again.");
// 			setLoading(false);
// 		}
// 	}

// 	return (
// 		<div className="min-h-screen flex p-5">
// 			<div className="flex-1 rounded-[30px] bg-primary-light hidden lg:block"></div>
// 			<div className="flex-1 flex items-center justify-center px-6">
// 				<div className="w-full max-w-[540px]">
// 					<form className="flex flex-col gap-6" onSubmit={HandleSubmit}>
// 						<h1 className="text-4xl text-center font-bold">Welcome Back!</h1>
// 						<input className="w-full h-14 rounded-[20px] bg-primary-light px-6 focus:outline-2"
// 							placeholder="Email" type="email"
// 							value={email} onChange={(e) => setEmail(e.target.value)}/>
// 						<input className="w-full h-14 rounded-[20px] bg-primary-light px-6 focus:outline-2"
// 							placeholder="Password" type="password"
// 							value={password} onChange={(e) => setPassword(e.target.value)}/>
// 						<Link className="text-primary hover:underline text-right text-sm" href="/forgot-password">Forget Password?</Link>
// 						<button className="w-full h-14 rounded-[20px] primary-action font-semibold text-xl cursor-pointer"
// 							type="submit" disabled={loading}>Login</button>
// 						{error && <p className="text-red-600 text-center">{error}</p>}
// 					</form>
// 					<p className="text-center mt-6">You don't have an account yet?{" "}
// 					<Link href="/register" className="text-primary hover:underline font-bold">Register</Link>
// 					</p>
// 				</div>
// 			</div>
// 		</div>
// 	);
// }
