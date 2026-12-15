"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getApplications, withdrawApplication, type Application } from "@/utils/applications";
import { useSocket } from "@/hooks/useSocket";
import PageHeader from "@/components/dashboard/PageHeader";
import AppRow from "@/components/dashboard/applicant/AppRow";
import StatusTabs, { type ApplicationStatus } from "@/components/dashboard/applicant/StatusBar";
import Link from "next/link";

type MyApplicationsProps = {
	initialApplications: Application[];
	initialError?: string;
};

export default function MyApplicationsPage({
	initialApplications,
	initialError = "",
}: MyApplicationsProps) {
	const router = useRouter();
	const searchParams = useSearchParams();
	const { onSocketEvent } = useSocket();
	const [applications, setApplications] = useState<Application[]>(initialApplications);
	const [error, setError] = useState(initialError);
	const [withdrawingId, setWithdrawingId] = useState<number | null>(null);
	const selectedApplicationId = searchParams.get("applicationId");

	useEffect(() => {
		if (!selectedApplicationId || !/^\d+$/.test(selectedApplicationId)) return;
		document
			.getElementById(`application-${selectedApplicationId}`)
			?.scrollIntoView({ behavior: "smooth", block: "center" });
	}, [applications, selectedApplicationId]);

	const loadApplications = useCallback(async () => {
		try {
			setError("");
			const data = await getApplications();
			setApplications(data);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not load your applications.");
		}
	}, []);

	useEffect(() => {
		const offCreated = onSocketEvent("application:created", () => void loadApplications());
		const offMoved = onSocketEvent("application:moved", () => void loadApplications());
		const offWithdrawn = onSocketEvent("application:withdrawn", () => void loadApplications());
		return () => {
			offCreated();
			offMoved();
			offWithdrawn();
		};
	}, [loadApplications, onSocketEvent]);

	async function handleWithdraw(application: Application) {
		setWithdrawingId(application.id);
		setError("");
		try {
			await withdrawApplication(application.id, application.version);
			await loadApplications();
			router.refresh();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not withdraw application.");
		} finally {
			setWithdrawingId(null);
		}
	}

	const status = searchParams.get("status") || "all";

	const filteredApplications = applications.filter((application) => {
		switch (status as ApplicationStatus) {
			case "in-progress":
				return application.outcome === "pending";
			case "approved":
				return application.outcome === "approved";
			case "rejected":
				return application.outcome === "rejected";
			case "withdrawn":
				return application.outcome === "withdrawn";
			default:
				return true;
		}
	});

	return (
		<div className="flex h-full min-h-0 flex-col">
			<PageHeader
				title="My applications"
				subtitle={error ? "" : `Total: ${filteredApplications.length}`}
			/>
			<div className="mb-6">
				<StatusTabs />
			</div>

			{error && <p className="mb-4 text-sm text-red-600">{error}</p>}

			<div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-2">
				{filteredApplications.length > 0 ? (
					filteredApplications.map((application) => (
						<div
							key={application.id}
							id={`application-${application.id}`}
							className={selectedApplicationId === String(application.id) ? "rounded-[20px] ring-2 ring-[#1A1A1A]/20" : ""}
						>
							<AppRow
								application={application}
								withdrawing={withdrawingId === application.id}
								onWithdraw={handleWithdraw}
							/>
						</div>
					))
				) : (
					<div className="flex flex-col items-center justify-center py-16 text-center">
						<h2 className="text-xl font-semibold text-[#1A1A1A]">No applications found</h2>

						<p className="mt-2 text-sm text-[#1A1A1A]/60">
							You don&apos;t have any applications in this category yet.
						</p>

						<Link
							className="mt-5 rounded-xl bg-[#1A1A1A] px-5 py-3 text-sm font-medium text-white"
							href="/dashboard"
						>
							Browse jobs
						</Link>
					</div>
				)}
			</div>
		</div>
	);
}