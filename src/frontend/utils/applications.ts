

export type Application = {
	id: number;
	jobTitle: string;
	location: string | null;
	employmentType: string | null;
	appliedAt: string;
	stage: 0 | 1 | 2; // 0 Received, 1 AI analysis, 2 Interview
	outcome: "pending" | "approved" | "rejected";
};

export const fakeApplications: Application[] = [
	{ id: 1, jobTitle: "Frontend developer", location: "Casablanca", employmentType: "FULL_TIME", appliedAt: "2026-12-06T09:00:00Z", stage: 0, outcome: "pending" },
	{ id: 2, jobTitle: "Backend developer", location: "Rabat", employmentType: "FULL_TIME", appliedAt: "2026-12-01T10:30:00Z", stage: 2, outcome: "pending" },
	{ id: 3, jobTitle: "UI designer", location: "Casablanca", employmentType: "PART_TIME", appliedAt: "2026-11-25T14:00:00Z", stage: 0, outcome: "rejected" },
	{ id: 4, jobTitle: "DevOps engineer", location: "Marrakech", employmentType: "FULL_TIME", appliedAt: "2026-11-18T08:15:00Z", stage: 2, outcome: "rejected" },
	{ id: 5, jobTitle: "Data analyst", location: "Casablanca", employmentType: "INTERNSHIP", appliedAt: "2026-11-10T16:45:00Z", stage: 2, outcome: "approved" },
];