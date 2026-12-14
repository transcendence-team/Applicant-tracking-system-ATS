import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";

const kpiPlaceholders = [
	{ label: "Total jobs", hint: "Open & draft postings" },
	{ label: "Total applications", hint: "All submissions" },
	{ label: "Active pipeline", hint: "In-review candidates" },
	{ label: "Terminal outcomes", hint: "Hired, rejected & withdrawn" },
];

export default function HrDashboard({ isAdmin = false }: { isAdmin?: boolean }) {
	return (
		<div className="flex flex-col gap-6">
			<PageHeader
				title={isAdmin ? "Admin Dashboard" : "HR Dashboard"}
				subtitle={
					isAdmin
						? "Platform analytics overview and recruiting metrics"
						: "Recruiting analytics overview and pipeline health"
				}
				action={
					<>
						<Link
							href="/dashboard/jobs"
							className="h-10 px-4 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold inline-flex items-center hover:bg-black"
						>
							Manage jobs
						</Link>
						<Link
							href="/dashboard/applications"
							className="h-10 px-4 rounded-[12px] bg-[#EDEDED] text-[#1A1A1A] text-sm font-semibold inline-flex items-center hover:bg-[#DEDEDE]"
						>
							Open pipeline
						</Link>
						{isAdmin && (
							<Link
								href="/dashboard/users"
								className="h-10 px-4 rounded-[12px] bg-[#EDEDED] text-[#1A1A1A] text-sm font-semibold inline-flex items-center hover:bg-[#DEDEDE]"
							>
								Manage users
							</Link>
						)}
					</>
				}
			/>

			<section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
				{kpiPlaceholders.map((kpi) => (
					<div
						key={kpi.label}
						className="rounded-[20px] border border-[#E5E5E5] bg-[#FAFAFA] p-5 flex flex-col gap-1"
					>
						<span className="text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/55">
							{kpi.label}
						</span>
						<span className="text-3xl font-bold text-[#1A1A1A]">--</span>
						<span className="text-xs text-[#1A1A1A]/55">{kpi.hint}</span>
					</div>
				))}
			</section>

			<section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
				<div className="lg:col-span-2 rounded-[20px] border border-[#E5E5E5] bg-white p-6 flex flex-col gap-2 min-h-[220px]">
					<h2 className="text-base font-bold text-[#1A1A1A]">Pipeline Funnel &amp; Application Trends</h2>
					<p className="text-sm text-[#1A1A1A]/60">
						Analytics template ready for stage breakdown and daily application volume charts.
					</p>
				</div>

				<div className="rounded-[20px] border border-[#E5E5E5] bg-white p-6 flex flex-col gap-2 min-h-[220px]">
					<h2 className="text-base font-bold text-[#1A1A1A]">AI Match Breakdown</h2>
					<p className="text-sm text-[#1A1A1A]/60">
						Analytics template ready for AI recommendation distribution across analyzed applications.
					</p>
				</div>
			</section>

			<section className={`grid grid-cols-1 ${isAdmin ? "lg:grid-cols-2" : ""} gap-4`}>
				<div className="rounded-[20px] border border-[#E5E5E5] bg-white p-6 flex flex-col gap-2 min-h-[180px]">
					<h2 className="text-base font-bold text-[#1A1A1A]">Recent Recruiting Activity</h2>
					<p className="text-sm text-[#1A1A1A]/60">
						Analytics template ready for recent job, application, and AI analysis events.
					</p>
				</div>

				{isAdmin && (
					<div className="rounded-[20px] border border-[#E5E5E5] bg-white p-6 flex flex-col justify-between gap-4 min-h-[180px]">
						<div className="flex flex-col gap-2">
							<h2 className="text-base font-bold text-[#1A1A1A]">Platform Administration</h2>
							<p className="text-sm text-[#1A1A1A]/60">
								Template slot for account counts by role and recent audit trail entries.
							</p>
						</div>
						<div className="flex flex-wrap gap-3">
							<Link
								href="/dashboard/users"
								className="text-sm font-semibold underline text-[#1A1A1A]"
							>
								Users &amp; roles →
							</Link>
							<Link
								href="/dashboard/audit"
								className="text-sm font-semibold underline text-[#1A1A1A]"
							>
								Audit logs →
							</Link>
						</div>
					</div>
				)}
			</section>
		</div>
	);
}
