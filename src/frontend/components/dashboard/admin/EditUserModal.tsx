"use client";

import { useState } from "react";
import { updateUser, fullName, type User, type UpdateUserInput } from "@/utils/users";
import type { UserRole } from "@/utils/roles";

export default function EditUserModal({
  user,
  isSelf,
  onClose,
  onSaved,
}: {
  user: User;
  isSelf: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [role, setRole] = useState<UserRole>(user.role);
  const [active, setActive] = useState(user.active);
  const [department, setDepartment] = useState(user.department ?? "");
  const [jobTitle, setJobTitle] = useState(user.jobTitle ?? "");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    const changes: UpdateUserInput = {};
    if (role !== user.role) changes.role = role;
    if (active !== user.active) changes.active = active;
    if (department !== (user.department ?? "")) changes.department = department;
    if (jobTitle !== (user.jobTitle ?? "")) changes.jobTitle = jobTitle;

    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }

    setError("");
    setSubmitting(true);
    try {
      await updateUser(user.id, changes);
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update user");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-md flex-col gap-4 rounded-2xl bg-white p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold">Edit {fullName(user)}</h2>
        <p className="text-sm text-gray-500">{user.email}</p>

        <select
          value={role}
          onChange={(e) => setRole(e.target.value as UserRole)}
          disabled={isSelf}
          className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-50"
        >
          <option value="ROLE_APPLICANT">Applicant</option>
          <option value="ROLE_HR">HR</option>
          <option value="ROLE_ADMIN">Admin</option>
        </select>

        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            disabled={isSelf}
          />
          Active
        </label>

        <input
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          placeholder="Department"
          className="rounded-lg border border-gray-300 px-3 py-2"
        />
        <input
          value={jobTitle}
          onChange={(e) => setJobTitle(e.target.value)}
          placeholder="Job title"
          className="rounded-lg border border-gray-300 px-3 py-2"
        />

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-4 py-2">
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="rounded-lg bg-[#1A1A1A] px-4 py-2 text-white disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}