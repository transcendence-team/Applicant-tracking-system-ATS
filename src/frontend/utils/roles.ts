export type UserRole = "ROLE_APPLICANT" | "ROLE_HR" | "ROLE_ADMIN";

export const VALID_ROLES = new Set<string>([
	"ROLE_APPLICANT",
	"ROLE_HR",
	"ROLE_ADMIN",
]);

export const ROUTE_ROLES: ReadonlyArray<{
	prefix: string;
	roles: readonly UserRole[];
}> = [
	// Applicant-only
	{ prefix: "/dashboard/myapplications", roles: ["ROLE_APPLICANT"] },

	// HR + Admin (Admin inherits all HR pages)
	{ prefix: "/dashboard/jobs", roles: ["ROLE_HR", "ROLE_ADMIN"] },
	{ prefix: "/dashboard/applications", roles: ["ROLE_HR", "ROLE_ADMIN"] },
	{ prefix: "/dashboard/candidates", roles: ["ROLE_HR", "ROLE_ADMIN"] },

	// Admin-only
	{ prefix: "/dashboard/users", roles: ["ROLE_ADMIN"] },
	{ prefix: "/dashboard/audit", roles: ["ROLE_ADMIN"] },
];

export function isRouteAllowedForRole(pathname: string, role: UserRole): boolean {
	const rule = ROUTE_ROLES.find(
		(r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`),
	);
	return rule ? rule.roles.includes(role) : true;
}
