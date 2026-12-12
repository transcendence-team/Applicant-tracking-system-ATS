"use client";

import { useEffect, useState } from "react";
import { getUsers, fullName, orDash, formatDate, type User } from "@/utils/users";
import { UserRole } from "@/utils/roles";

const ROLE_STYLES: Record<UserRole, string> = {
  ROLE_ADMIN: "bg-purple-100 text-purple-700",
  ROLE_HR: "bg-blue-100 text-blue-700",
  ROLE_APPLICANT: "bg-gray-100 text-gray-700",
};

const ROLE_LABELS: Record<UserRole, string> = {
  ROLE_ADMIN: "Admin",
  ROLE_HR: "HR",
  ROLE_APPLICANT: "Applicant",
};

export default function UsersTable() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    getUsers()
      .then(setUsers)
      .catch(() => setError("Could not load users."))
      .finally(() => setLoading(false));
  }, []);

  const query = search.trim().toLowerCase();
  const filtered = users.filter(
    (u) =>
      fullName(u).toLowerCase().includes(query) ||
      u.email.toLowerCase().includes(query),
  );

  if (loading) return <p>Loading...</p>;
  if (error) return <p className="text-red-600">{error}</p>;

  return (
    <div className="flex flex-col gap-4">
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by name or email"
        className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2"
      />

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-gray-500">
            <tr>
              <th className="py-2 pr-4">Name</th>
              <th className="py-2 pr-4">Email</th>
              <th className="py-2 pr-4">Role</th>
              <th className="py-2 pr-4">Status</th>
              <th className="py-2 pr-4">Department</th>
              <th className="py-2 pr-4">Job title</th>
              <th className="py-2 pr-4">Last login</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((u) => (
              <tr key={u.id} className="border-b">
                <td className="py-2 pr-4">{fullName(u)}</td>
                <td className="py-2 pr-4">{u.email}</td>
                <td className="py-2 pr-4">
                  <span className={`rounded-full px-2 py-1 text-xs ${ROLE_STYLES[u.role]}`}>
                    {ROLE_LABELS[u.role]}
                  </span>
                </td>
                <td className="py-2 pr-4">
                  <span
                    className={`rounded-full px-2 py-1 text-xs ${
                      u.active ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
                    }`}
                  >
                    {u.active ? "Active" : "Inactive"}
                  </span>
                </td>
                <td className="py-2 pr-4">{orDash(u.department)}</td>
                <td className="py-2 pr-4">{orDash(u.jobTitle)}</td>
                <td className="py-2 pr-4">{formatDate(u.lastLoginAt)}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-gray-500">
                  No users found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}