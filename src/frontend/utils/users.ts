import { authFetch } from "@/utils/auth";
import { UserRole } from "./roles";

export type User = {
  id: string;
  email: string;
  role: UserRole;
  firstName: string | null;
  lastName: string | null;
  active: boolean;
  department: string | null;
  jobTitle: string | null;
  createdAt: string;
  lastLoginAt: string | null;
};

export type CreateUserInput = {
  email: string;
  password: string;
  role: UserRole;
  firstName: string;
  lastName: string;
};

export async function getUsers(): Promise<User[]> {
  const res = await authFetch("/api/auth/users");
  if (!res.ok) throw new Error("Failed to load users");
  return res.json();
}

export function orDash(value: string | null | undefined): string {
  return value && value.trim() ? value : "-";
}

export function fullName(user: User): string {
  return orDash(`${user.firstName ?? ""} ${user.lastName ?? ""}`);
}

export function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleString() : "-";
}

export async function createUser(input: CreateUserInput): Promise<void> {
  const res = await authFetch("/api/auth/create-user", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.message ?? "Could not create user");
  }
}