"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getApplications, withdrawApplication, type Application } from "@/utils/applications";
import { useSocket } from "@/hooks/useSocket";
import PageHeader from "@/components/dashboard/PageHeader";
import AppRow from "@/components/dashboard/applicant/AppRow";
import FilterTabs from "@/components/ui/FilterTabs";
import Link from "next/link";

const statusOptions = [
	{ label: "All", value: "all", outcome: null },
	{ label: "In progress", value: "in-progress", outcome: "pending" },
	{ label: "Approved", value: "approved", outcome: "approved" },
	{ label: "Rejected", value: "rejected", outcome: "rejected" },
	{ label: "Withdrawn", value: "withdrawn", outcome: "withdrawn" },
] as const;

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

	const status = statusOptions.find((option) => option.value === searchParams.get("status")) ?? statusOptions[0];
	const filteredApplications = status.outcome === null
		? applications
		: applications.filter((application) => application.outcome === status.outcome);

	function changeStatus(value: (typeof statusOptions)[number]["value"]) {
		const url = new URL(window.location.href);
		if (value === "all") url.searchParams.delete("status");
		else url.searchParams.set("status", value);
		if (url.href !== window.location.href) window.history.pushState(null, "", url);
	}

	return (
		<div className="flex h-full min-h-0 flex-col">
			<PageHeader
				title="My applications"
				subtitle={error ? "" : `Total: ${filteredApplications.length}`}
			/>
			<div className="mb-5">
				<FilterTabs
					label="Application status"
					options={statusOptions}
					value={status.value}
					onChange={changeStatus}
					balanceRows
				/>
			</div>

			{error && <p className="mb-4 text-sm text-red-600">{error}</p>}

			<div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-2">
				{filteredApplications.length > 0 ? (
					filteredApplications.map((application) => (
						<div
							key={application.id}
							id={`application-${application.id}`}
							className={selectedApplicationId === String(application.id) ? "rounded-[20px] ring-2 ring-primary/20" : ""}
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
						<h2 className="text-xl font-semibold text-primary-dark">No applications found</h2>

						<p className="mt-2 text-sm text-primary-dark/70">
							You don&apos;t have any applications in this category yet.
						</p>

						<Link
							className="mt-5 rounded-xl primary-action px-5 py-3 text-sm font-medium"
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
