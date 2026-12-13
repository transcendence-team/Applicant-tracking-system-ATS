"use client";

import { useEffect, useState } from "react";
import { getUsers, fullName, orDash, formatDate, type User } from "@/utils/users";
import { UserRole } from "@/utils/roles";
import Tag from "@/components/ui/Tag";
import CreateUserModal from "./CreateUserModal";
import EditUserModal from "./EditUserModal";
import DeleteUserModal from "./DeleteUserModal";

const ROLE_STYLES: Record<UserRole, string> = {
  ROLE_ADMIN: "border-purple-700 text-purple-700",
  ROLE_HR: "border-blue-700 text-blue-700",
  ROLE_APPLICANT: "border-gray-600 text-gray-600",
};

const ROLE_LABELS: Record<UserRole, string> = {
  ROLE_ADMIN: "Admin",
  ROLE_HR: "HR",
  ROLE_APPLICANT: "Applicant",
};

export default function UsersTable({currentUserId}: {currentUserId: string})
{
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);

  function loadUsers() {
    getUsers()
      .then(setUsers)
      .catch(() => setError("Could not load users."))
      .finally(() => setLoading(false));
  }

  useEffect(loadUsers, []);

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
      <div className="flex items-center justify-between gap-4">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or email"
          className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2"
        />
        <button
          onClick={() => setShowCreate(true)}
          className="rounded-lg bg-[#1A1A1A] px-4 py-2 text-white"
        >
          Create user
        </button>
      </div>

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
              <th className="py-2 pr-4">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((u) => (
              <tr key={u.id} className="border-b">
                <td className="py-2 pr-4">{fullName(u)}</td>
                <td className="py-2 pr-4">{u.email}</td>
                <td className="py-2 pr-4">
                  <Tag className={ROLE_STYLES[u.role]}>{ROLE_LABELS[u.role]}</Tag>
                </td>
                <td className="py-2 pr-4">
                  <Tag className={u.active ? "border-green-700 text-green-700" : "border-red-700 text-red-700"}>
                    {u.active ? "Active" : "Inactive"}
                  </Tag>
                </td>
                <td className="py-2 pr-4">{orDash(u.department)}</td>
                <td className="py-2 pr-4">{orDash(u.jobTitle)}</td>
                <td className="py-2 pr-4">{formatDate(u.lastLoginAt)}</td>
                <td className="py-2 pr-4">
                  <div className="flex gap-3">
                    <button onClick={() => setEditing(u)} className="text-blue-700">
                      Edit
                    </button>
                    <button
                      onClick={() => setDeleting(u)}
                      disabled={u.id === currentUserId}
                      className="text-red-600 disabled:opacity-40">
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="py-6 text-center text-gray-500">
                  No users found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {showCreate && (<CreateUserModal onClose={() => setShowCreate(false)} onCreated={loadUsers} />)}
        {editing && (
          <EditUserModal
            user={editing}
            isSelf={editing.id === currentUserId}
            onClose={() => setEditing(null)}
            onSaved={loadUsers}/>)}
        {deleting && (
          <DeleteUserModal
            user={deleting}
            onClose={() => setDeleting(null)}
            onDeleted={loadUsers} />)}
    </div>
  );
}