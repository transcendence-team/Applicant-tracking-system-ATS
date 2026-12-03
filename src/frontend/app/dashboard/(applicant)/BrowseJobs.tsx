"use client";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getJobById, getJobs, type Job } from "@/utils/jobs";
import {
	fetchAllApplications,
	type ApplicationItem,
	type UploadedResume,
} from "@/utils/applications";
import { useAuth } from "@/hooks/useAuth";
import { useSocket } from "@/hooks/useSocket";
import PageHeader from "@/components/dashboard/PageHeader";
import FilterBar from "@/components/dashboard/Filterbar";
import JobGrid from "@/components/dashboard/JobGrid";

function parseSalaryParam(raw: string | null): number | null {
	if (raw === null || raw.trim() === "") return null;
	const num = Number(raw);
	return Number.isFinite(num) && num >= 0 ? num : null;
}

export default function BrowseJobs() {
	const searchParams = useSearchParams();
	const { user, isStaff } = useAuth();
	const { onSocketEvent } = useSocket();
	const [jobs, setJobs] = useState<Job[]>([]);
	const [applications, setApplications] = useState<ApplicationItem[]>([]);
	const [extraResumes, setExtraResumes] = useState<UploadedResume[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	useEffect(() => {
		let cancelled = false;

		getJobs()
			.then((data) => {
				if (!cancelled) setJobs(data);
			})
			.catch(() => {
				if (!cancelled) setError("Could not load jobs. Please try again later.");
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (!user || isStaff) return;
		let cancelled = false;

		fetchAllApplications()
			.then((items) => {
				if (!cancelled) setApplications(items);
			})
			.catch(() => {
				// Non-fatal: applicant can still browse jobs
			});

		return () => {
			cancelled = true;
		};
	}, [user, isStaff]);

	useEffect(() => {
		const upsertJob = async (jobId: number) => {
			try {
				const fresh = await getJobById(jobId, { auth: false });
				if (fresh.status && fresh.status !== "OPEN") {
					setJobs((prev) => prev.filter((j) => j.id !== jobId));
					return;
				}
				setJobs((prev) => {
					const exists = prev.some((j) => j.id === fresh.id);
					if (exists) {
						return prev.map((j) => (j.id === fresh.id ? fresh : j));
					}
					return [fresh, ...prev];
				});
			} catch {
				setJobs((prev) => prev.filter((j) => j.id !== jobId));
			}
		};

		const offCreated = onSocketEvent("job:created", (payload) => {
			if (payload.status && payload.status !== "OPEN") return;
			void upsertJob(payload.jobId);
		});

		const offUpdated = onSocketEvent("job:updated", (payload) => {
			if (payload.status && payload.status !== "OPEN") {
				setJobs((prev) => prev.filter((j) => j.id !== payload.jobId));
				return;
			}
			void upsertJob(payload.jobId);
		});

		const offDeleted = onSocketEvent("job:deleted", (payload) => {
			setJobs((prev) => prev.filter((j) => j.id !== payload.jobId));
		});

		const offMoved = onSocketEvent("application:moved", (payload) => {
			if (!user || payload.userId !== user.id) return;
			setApplications((prev) =>
				prev.map((app) =>
					app.id === payload.applicationId
						? {
								...app,
								statusId: payload.toStatusId,
								version: payload.version,
								updatedAt: payload.changedAt,
								status: {
									...app.status,
									id: payload.toStatusId,
									name: payload.toStatusName ?? app.status.name,
								},
							}
						: app
				)
			);
		});

		const offWithdrawn = onSocketEvent("application:withdrawn", (payload) => {
			if (!user || payload.userId !== user.id) return;
			setApplications((prev) =>
				prev.map((app) =>
					app.id === payload.applicationId
						? {
								...app,
								statusId: payload.statusId,
								version: payload.version,
								updatedAt: payload.timestamp,
								status: {
									...app.status,
									id: payload.statusId,
									name: payload.statusName ?? "Withdrawn",
									isTerminal: true,
								},
							}
						: app
				)
			);
		});

		return () => {
			offCreated();
			offUpdated();
			offDeleted();
			offMoved();
			offWithdrawn();
		};
	}, [onSocketEvent, user]);

	const handleApplied = useCallback(
		(application: ApplicationItem, resume: UploadedResume) => {
			setApplications((prev) => [
				application,
				...prev.filter((a) => a.id !== application.id),
			]);
			setExtraResumes((prev) => [resume, ...prev.filter((r) => r.id !== resume.id)]);
		},
		[]
	);

	const applicationsByJobId = new Map<number, ApplicationItem>();
	for (const app of applications) {
		applicationsByJobId.set(app.jobId, app);
	}

	const resumeMap = new Map<number, UploadedResume>();
	for (const r of extraResumes) {
		resumeMap.set(r.id, r);
	}
	for (const app of applications) {
		if (app.resume) {
			resumeMap.set(app.resume.id, app.resume);
		}
	}
	const knownResumes = [...resumeMap.values()];

	const city = searchParams.get("city");
	const type = searchParams.get("type");
	const minSalary = parseSalaryParam(searchParams.get("min"));
	const maxSalary = parseSalaryParam(searchParams.get("max"));
	const invalidSalaryRange =
		minSalary !== null && maxSalary !== null && minSalary > maxSalary;

	const filtered = invalidSalaryRange
		? []
		: jobs.filter((job) => {
				if (city && job.location !== city) return false;
				if (type && job.employmentType !== type) return false;
				if (minSalary !== null || maxSalary !== null) {
					if (job.salaryMin === null && job.salaryMax === null) return false;
					const jobMax = job.salaryMax ?? job.salaryMin!;
					const jobMin = job.salaryMin ?? job.salaryMax!;
					if (minSalary !== null && jobMax < minSalary) return false;
					if (maxSalary !== null && jobMin > maxSalary) return false;
				}
				return true;
			});

	const cities = [
		...new Set(jobs.map((j) => j.location).filter((l): l is string => l !== null)),
	];
	const types = [
		...new Set(
			jobs.map((j) => j.employmentType).filter((t): t is string => t !== null)
		),
	];

	return (
		<div className="h-full flex flex-col">
			<PageHeader
				title="Browse jobs"
				subtitle={
					loading ? "Loading..." : error ? "" : `Available: ${filtered.length}`
				}
			/>
			<div className="mb-6">
				<FilterBar cities={cities} types={types} />
			</div>
			<div className="flex-1 min-h-0 overflow-y-auto">
				{loading ? (
					<p className="text-[#1A1A1A]/70">Loading jobs...</p>
				) : error ? (
					<p className="text-red-600">{error}</p>
				) : invalidSalaryRange ? (
					<p className="text-[#1A1A1A]/70">
						Min salary cannot exceed max salary.
					</p>
				) : filtered.length === 0 ? (
					<p className="text-[#1A1A1A]/70">No jobs found.</p>
				) : (
					<JobGrid
						jobs={filtered}
						applicationsByJobId={applicationsByJobId}
						knownResumes={knownResumes}
						onApplied={handleApplied}
					/>
				)}
			</div>
		</div>
	);
}
