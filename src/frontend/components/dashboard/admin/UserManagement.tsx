"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import EmptyState from "@/components/ui/EmptyState";
import FilterTabs from "@/components/ui/FilterTabs";
import Input from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import Select from "@/components/ui/Select";
import Badge, { type BadgeTone } from "@/components/ui/Badge";
import FeedbackMessage, { type Feedback } from "@/components/ui/FeedbackMessage";
import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { useAvatar } from "@/hooks/useAvatar";
import {
	ApiError,
	apiFetch,
	formatRoleLabel,
	userDisplayName,
	userInitials,
	type UserProfile,
	type UserRole,
} from "@/utils/api";

type RoleFilter = "ALL" | UserRole;
type ActiveFilter = "ALL" | "ACTIVE" | "DISABLED";

const roles: UserRole[] = ["ROLE_APPLICANT", "ROLE_HR", "ROLE_ADMIN"];
const roleOptions = roles.map((value) => ({ value, label: formatRoleLabel(value) }));
const roleFilters = [{ value: "ALL", label: "All roles" }, ...roleOptions] as const;
const accountStatuses = [
	{ value: "ALL", label: "All statuses" },
	{ value: "ACTIVE", label: "Active only" },
	{ value: "DISABLED", label: "Disabled only" },
];

const emptyAccount = { firstName: "", lastName: "", email: "", password: "", role: "ROLE_HR" as UserRole };

const roleTones: Record<UserRole, BadgeTone> = {
	ROLE_ADMIN: "primary",
	ROLE_HR: "outline",
	ROLE_APPLICANT: "neutral",
};

function isSameUser(a?: string | null, b?: string | null): boolean {
	return Boolean(a && b && a.toLowerCase() === b.toLowerCase());
}

export default function AdminUsersPage() {
	const { user: currentUser, loading: authLoading, isAdmin, setUser } = useAuth();
	const { invalidateUserAvatar } = useAvatar();
	const [users, setUsers] = useState<UserProfile[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [search, setSearch] = useState("");
	const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
	const [activeFilter, setActiveFilter] = useState<ActiveFilter>("ALL");

	const [editor, setEditor] = useState<"create" | UserProfile | null>(null);
	const createOpen = editor === "create";
	const editingUser = createOpen ? null : editor;
	const editingSelf = isSameUser(currentUser?.id, editingUser?.id);
	const [saving, setSaving] = useState(false);
	const [formError, setFormError] = useState("");
	const [createForm, setCreateForm] = useState(emptyAccount);
	const [editForm, setEditForm] = useState({
		role: "ROLE_APPLICANT" as UserRole,
		active: true,
		department: "",
		jobTitle: "",
	});

	const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
	const [deleting, setDeleting] = useState(false);
	const [deleteError, setDeleteError] = useState("");
	const [feedback, setFeedback] = useState<Feedback | null>(null);

	const loadUsers = useCallback((signal?: AbortSignal) => {
		return apiFetch<UserProfile[]>("/api/auth/users", { signal })
			.then((data) => {
				if (signal?.aborted) return;
				setUsers(data);
				setError("");
			})
			.catch((err: unknown) => {
				if (!signal?.aborted) setError(err instanceof ApiError ? err.message : "Could not load user accounts.");
			})
			.finally(() => {
				if (!signal?.aborted) setLoading(false);
			});
	}, []);

	useEffect(() => {
		if (authLoading || !isAdmin) return;
		const controller = new AbortController();
		void loadUsers(controller.signal);
		return () => controller.abort();
	}, [authLoading, isAdmin, loadUsers]);

	function createField(name: Exclude<keyof typeof emptyAccount, "role">) {
		return {
			name,
			value: createForm[name],
			onChange: (event: React.ChangeEvent<HTMLInputElement>) => setCreateForm({ ...createForm, [name]: event.target.value }),
		};
	}

	function openEditModal(target: UserProfile) {
		setEditor(target);
		setEditForm({
			role: target.role,
			active: target.active,
			department: target.department ?? "",
			jobTitle: target.jobTitle ?? "",
		});
		setFormError("");
	}

	async function handleCreateSubmit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setFormError("");

		const firstName = createForm.firstName.trim();
		const lastName = createForm.lastName.trim();
		const email = createForm.email.trim();
		if (!firstName || !lastName || !email) {
			setFormError("First name, last name, and email are required.");
			return;
		}
		if (createForm.password.length < 6) {
			setFormError("Password must be at least 6 characters.");
			return;
		}

		setSaving(true);
		try {
			await apiFetch<string>("/api/auth/create-user", {
				method: "POST",
				body: JSON.stringify({
					firstName,
					lastName,
					email,
					password: createForm.password,
					role: createForm.role,
				}),
			});
			await loadUsers();
			setEditor(null);
			setCreateForm(emptyAccount);
			setFeedback({
				kind: "success",
				message: `Created account for ${email} (${formatRoleLabel(createForm.role)}).`,
			});
		} catch (err) {
			setFormError(
				err instanceof ApiError ? err.message : "Could not create user."
			);
		} finally {
			setSaving(false);
		}
	}

	async function handleEditSubmit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		if (!editingUser) return;
		setFormError("");
		setSaving(true);

		try {
			const payload: Record<string, unknown> = {
				department: editForm.department.trim(),
				jobTitle: editForm.jobTitle.trim(),
			};
			if (!editingSelf) {
				payload.role = editForm.role;
				payload.active = editForm.active;
			}

			const updated = await apiFetch<UserProfile>(
				`/api/auth/users/${editingUser.id}`,
				{
					method: "PATCH",
					body: JSON.stringify(payload),
				}
			);
			setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
			if (editingSelf) {
				setUser(updated);
			}
			setEditor(null);
			setFeedback({
				kind: "success",
				message: `Updated account for ${userDisplayName(updated)}.`,
			});
		} catch (err) {
			setFormError(
				err instanceof ApiError ? err.message : "Could not update user."
			);
		} finally {
			setSaving(false);
		}
	}

	async function handleDelete(target: UserProfile) {
		if (isSameUser(currentUser?.id, target.id)) {
			setDeleteError("You cannot delete your own admin account from this screen.");
			return;
		}
		setDeleting(true);
		setDeleteError("");
		setFeedback(null);
		try {
			await apiFetch<void>(`/api/auth/users/${target.id}`, {
				method: "DELETE",
			});
			invalidateUserAvatar(target.id);
			setUsers((prev) => prev.filter((u) => u.id !== target.id));
			setDeleteTarget(null);
			setFeedback({
				kind: "success",
				message: `Deleted account ${target.email}.`,
			});
		} catch (err) {
			setDeleteError(err instanceof ApiError ? err.message : "Could not delete user.");
		} finally {
			setDeleting(false);
		}
	}

	if (!authLoading && !isAdmin) {
		return (
			<div className="bg-white rounded-[24px] p-10 border border-primary/15 max-w-xl">
				<h1 className="text-2xl font-bold text-primary-dark">Admin access required</h1>
				<p className="text-sm text-primary-dark/70 mt-2">
					User and role management is restricted to administrators.
				</p>
				<Link
					href="/dashboard"
					className="inline-block mt-5 px-5 py-2.5 rounded-[12px] primary-action text-sm font-semibold"
				>
					Back to dashboard
				</Link>
			</div>
		);
	}

	const query = search.trim().toLowerCase();
	const filteredUsers = users.filter((u) => {
		if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
		if (activeFilter === "ACTIVE" && !u.active) return false;
		if (activeFilter === "DISABLED" && u.active) return false;
		if (!query) return true;
		return (
			userDisplayName(u).toLowerCase().includes(query) ||
			u.email.toLowerCase().includes(query) ||
			(u.department ?? "").toLowerCase().includes(query) ||
			(u.jobTitle ?? "").toLowerCase().includes(query)
		);
	});

	function closeForm() {
		setEditor(null);
		setCreateForm(emptyAccount);
	}

	return (
		<div className="@container flex h-full min-h-0 flex-col">
			<PageHeader
				title="Users & roles"
				subtitle={loading ? "Loading..." : `${filteredUsers.length} of ${users.length} account${users.length === 1 ? "" : "s"}`}
				action={
					<Button
						type="button"
						size="sm"
						onClick={() => {
							setFormError("");
							setEditor("create");
						}}
					>
						+ Create user
					</Button>
				}
			/>

			<div className="mb-5 flex shrink-0 flex-wrap items-center gap-2">
				<FilterTabs<RoleFilter>
					label="Filter by role"
					options={roleFilters}
					value={roleFilter}
					onChange={setRoleFilter}
					compact
				/>
				<div className="grid min-w-0 flex-1 basis-full grid-cols-[minmax(0,1fr)_auto] gap-2 @3xl:basis-80">
					<Input
						compact
						type="search"
						label="Search users by name, email, department or job title"
						placeholder="Search users..."
						value={search}
						onChange={(e) => setSearch(e.target.value)}
					/>
					<Select
						aria-label="Filter by account status"
						options={accountStatuses}
						value={activeFilter}
						onChange={(e) => setActiveFilter(e.target.value as ActiveFilter)}
						className="h-11 rounded-xl border border-primary/25 bg-white px-2 text-sm"
					/>
				</div>
			</div>

			{feedback && (
				<FeedbackMessage
					kind={feedback.kind}
					className={`mb-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
						feedback.kind === "success" ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"
					}`}
				>
					<span className="min-w-0 break-words">{feedback.message}</span>
					<button type="button" aria-label="Dismiss message" onClick={() => setFeedback(null)} className="cursor-pointer">✕</button>
				</FeedbackMessage>
			)}

			<div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
				{loading ? (
					<FeedbackMessage kind="info">Loading user accounts...</FeedbackMessage>
				) : error ? (
					<FeedbackMessage>{error}</FeedbackMessage>
				) : filteredUsers.length === 0 ? (
					<EmptyState bordered title="No users match your filters" />
				) : filteredUsers.map((account) => {
					const isSelf = isSameUser(currentUser?.id, account.id);
					const position = [account.jobTitle, account.department].filter(Boolean).join(" @ ");
					return (
						<article
							key={account.id}
							className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-primary/15 bg-white p-4 sm:p-5"
						>
							<div className="flex min-w-0 flex-1 basis-full items-center gap-3 @xl:basis-80">
								<Avatar userId={account.id} initials={userInitials(account)} alt={userDisplayName(account)} />
								<div className="min-w-0">
									<div className="flex flex-wrap items-center gap-2">
										<h2 className="truncate text-sm font-bold">{userDisplayName(account)}</h2>
										{isSelf && <Badge tone="outline">You</Badge>}
										<Badge tone={roleTones[account.role]}>
											{formatRoleLabel(account.role)}
										</Badge>
										<Badge tone={account.active ? "success" : "danger"}>
											{account.active ? "Active" : "Disabled"}
										</Badge>
									</div>
									<p className="mt-0.5 break-words text-xs text-primary-dark/65">
										{account.email}{position && ` · ${position}`}
									</p>
									<p className="mt-0.5 text-[11px] text-primary-dark/70">
										Joined {new Date(account.createdAt).toLocaleDateString()}
										{account.lastLoginAt && ` · Last login ${new Date(account.lastLoginAt).toLocaleString()}`}
									</p>
								</div>
							</div>
							<div className="ml-auto flex gap-2">
								<Button type="button" size="xs" variant="secondary" onClick={() => openEditModal(account)}>
									Edit
								</Button>
								{!isSelf && (
									<Button
										type="button"
										size="xs"
										variant="dangerOutline"
										onClick={() => {
											setDeleteError("");
											setDeleteTarget(account);
										}}
									>
										Delete
									</Button>
								)}
							</div>
						</article>
					);
				})}
			</div>

			{editor && (
				<Modal title={createOpen ? "Create user account" : "Edit account"} onClose={closeForm} locked={saving}>
					{editingUser && (
						<div className="mt-2 flex items-center gap-3">
							<Avatar userId={editingUser.id} initials={userInitials(editingUser)} alt={userDisplayName(editingUser)} size="sm" />
							<p className="min-w-0 break-words text-sm text-primary-dark/70">
								{userDisplayName(editingUser)} ({editingUser.email})
							</p>
						</div>
					)}
					<form className="mt-5 space-y-4" onSubmit={createOpen ? handleCreateSubmit : handleEditSubmit}>
						{createOpen && (
							<>
								<div className="grid gap-4 sm:grid-cols-2">
									<Input label="First name" required maxLength={100} {...createField("firstName")} />
									<Input label="Last name" required maxLength={100} {...createField("lastName")} />
								</div>
								<Input type="email" label="Email" required {...createField("email")} />
								<Input
									type="password"
									label="Temporary password (min 6 chars)"
									required
									minLength={6}
									autoComplete="new-password"
									{...createField("password")}
								/>
							</>
						)}

						<label className="flex flex-col gap-1 font-semibold">
							Role{createOpen && " *"}
							<Select
								options={roleOptions}
								value={createOpen ? createForm.role : editForm.role}
								disabled={editingSelf}
								onChange={(event) => {
									const role = event.target.value as UserRole;
									if (createOpen) setCreateForm({ ...createForm, role });
									else setEditForm({ ...editForm, role });
								}}
							/>
						</label>

						{editingUser && (
							<>
								<label className="flex items-center justify-between gap-3 rounded-xl bg-primary-light p-3.5">
									<span>
										<span className="block text-sm font-semibold">Account active</span>
										<span className="block text-xs text-primary-dark/70">
											{editingSelf
												? "You cannot change your own role or deactivate your own account."
												: "Disabled accounts cannot log in."}
										</span>
									</span>
									<input
										type="checkbox"
										checked={editForm.active}
										disabled={editingSelf}
										onChange={(e) => setEditForm({ ...editForm, active: e.target.checked })}
										className="size-5 shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
									/>
								</label>
								<div className="grid gap-4 sm:grid-cols-2">
									<Input
										label="Department"
										value={editForm.department}
										onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
										placeholder="e.g. Engineering"
									/>
									<Input
										label="Job title"
										value={editForm.jobTitle}
										onChange={(e) => setEditForm({ ...editForm, jobTitle: e.target.value })}
										placeholder="e.g. Talent Lead"
									/>
								</div>
							</>
						)}

						<FeedbackMessage>{formError}</FeedbackMessage>
						<div className="flex flex-wrap justify-end gap-2 pt-2">
							<Button type="button" size="sm" variant="secondary" disabled={saving} onClick={closeForm}>
								Cancel
							</Button>
							<Button type="submit" size="sm" disabled={saving}>
								{createOpen ? (saving ? "Creating..." : "Create user") : (saving ? "Saving..." : "Save changes")}
							</Button>
						</div>
					</form>
				</Modal>
			)}

			{deleteTarget && (
				<ConfirmDialog
					title="Delete user?"
					description={<>Permanently delete the account for <strong>{deleteTarget.email}</strong>?</>}
					confirmLabel="Confirm delete"
					busyLabel="Deleting..."
					busy={deleting}
					error={deleteError}
					onConfirm={() => handleDelete(deleteTarget)}
					onClose={() => setDeleteTarget(null)}
				/>
			)}
		</div>
	);
}
