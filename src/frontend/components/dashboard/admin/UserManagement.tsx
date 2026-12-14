"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";
import { useAuth } from "@/hooks/useAuth";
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

const ROLES: UserRole[] = ["ROLE_APPLICANT", "ROLE_HR", "ROLE_ADMIN"];

function roleBadgeStyle(role: UserRole): string {
	switch (role) {
		case "ROLE_ADMIN":
			return "bg-purple-100 text-purple-800 border-purple-200";
		case "ROLE_HR":
			return "bg-blue-100 text-blue-800 border-blue-200";
		case "ROLE_APPLICANT":
			return "bg-neutral-100 text-neutral-800 border-neutral-200";
	}
}

function isSameUser(a?: string | null, b?: string | null): boolean {
	return Boolean(a && b && a.toLowerCase() === b.toLowerCase());
}

export default function AdminUsersPage() {
	const { user: currentUser, loading: authLoading, isAdmin, setUser } = useAuth();
	const [users, setUsers] = useState<UserProfile[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [search, setSearch] = useState("");
	const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
	const [activeFilter, setActiveFilter] = useState<ActiveFilter>("ALL");

	const [createOpen, setCreateOpen] = useState(false);
	const [createForm, setCreateForm] = useState({
		firstName: "",
		lastName: "",
		email: "",
		password: "",
		role: "ROLE_HR" as UserRole,
	});
	const [createError, setCreateError] = useState("");
	const [creating, setCreating] = useState(false);

	const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
	const [editForm, setEditForm] = useState({
		role: "ROLE_APPLICANT" as UserRole,
		active: true,
		department: "",
		jobTitle: "",
	});
	const [editError, setEditError] = useState("");
	const [savingEdit, setSavingEdit] = useState(false);

	const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
	const [deletingId, setDeletingId] = useState<string | null>(null);
	const [feedback, setFeedback] = useState<{
		type: "success" | "error";
		text: string;
	} | null>(null);

	const loadUsers = useCallback(async () => {
		try {
			const data = await apiFetch<UserProfile[]>("/api/auth/users");
			setUsers(data);
			setError("");
		} catch (err) {
			setError(
				err instanceof ApiError ? err.message : "Could not load user accounts."
			);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		if (authLoading || !isAdmin) return;
		let cancelled = false;

		apiFetch<UserProfile[]>("/api/auth/users")
			.then((data) => {
				if (cancelled) return;
				setUsers(data);
				setError("");
			})
			.catch((err) => {
				if (cancelled) return;
				setError(
					err instanceof ApiError
						? err.message
						: "Could not load user accounts."
				);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [authLoading, isAdmin]);

	useEffect(() => {
		if (!createOpen && !editingUser) return;
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") {
				if (!creating) setCreateOpen(false);
				if (!savingEdit) setEditingUser(null);
			}
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [createOpen, editingUser, creating, savingEdit]);

	function openEditModal(target: UserProfile) {
		setEditingUser(target);
		setEditForm({
			role: target.role,
			active: target.active,
			department: target.department ?? "",
			jobTitle: target.jobTitle ?? "",
		});
		setEditError("");
	}

	async function handleCreateSubmit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setCreateError("");

		const firstName = createForm.firstName.trim();
		const lastName = createForm.lastName.trim();
		const email = createForm.email.trim();
		if (!firstName || !lastName || !email) {
			setCreateError("First name, last name, and email are required.");
			return;
		}
		if (createForm.password.length < 6) {
			setCreateError("Password must be at least 6 characters.");
			return;
		}

		setCreating(true);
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
			setCreateOpen(false);
			setCreateForm({
				firstName: "",
				lastName: "",
				email: "",
				password: "",
				role: "ROLE_HR",
			});
			setFeedback({
				type: "success",
				text: `Created account for ${email} (${formatRoleLabel(createForm.role)}).`,
			});
		} catch (err) {
			setCreateError(
				err instanceof ApiError ? err.message : "Could not create user."
			);
		} finally {
			setCreating(false);
		}
	}

	async function handleEditSubmit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		if (!editingUser) return;
		setEditError("");
		setSavingEdit(true);
		const editingSelf = isSameUser(currentUser?.id, editingUser.id);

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
			setEditingUser(null);
			setFeedback({
				type: "success",
				text: `Updated account for ${userDisplayName(updated)}.`,
			});
		} catch (err) {
			setEditError(
				err instanceof ApiError ? err.message : "Could not update user."
			);
		} finally {
			setSavingEdit(false);
		}
	}

	async function handleDelete(target: UserProfile) {
		if (isSameUser(currentUser?.id, target.id)) {
			setFeedback({
				type: "error",
				text: "You cannot delete your own admin account from this screen.",
			});
			return;
		}
		setDeletingId(target.id);
		setFeedback(null);
		try {
			await apiFetch<void>(`/api/auth/users/${target.id}`, {
				method: "DELETE",
			});
			setUsers((prev) => prev.filter((u) => u.id !== target.id));
			setConfirmDeleteId(null);
			setFeedback({
				type: "success",
				text: `Deleted account ${target.email}.`,
			});
		} catch (err) {
			setFeedback({
				type: "error",
				text: err instanceof ApiError ? err.message : "Could not delete user.",
			});
		} finally {
			setDeletingId(null);
		}
	}

	if (!authLoading && !isAdmin) {
		return (
			<div className="bg-white rounded-[24px] p-10 border border-[#EDEDED] max-w-xl">
				<h1 className="text-2xl font-bold text-[#1A1A1A]">Admin access required</h1>
				<p className="text-sm text-[#1A1A1A]/70 mt-2">
					User and role management is restricted to administrators.
				</p>
				<Link
					href="/dashboard"
					className="inline-block mt-5 px-5 py-2.5 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black"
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

	return (
		<div className="h-full flex flex-col">
			<PageHeader
				title="Users & roles"
				subtitle={
					loading
						? "Loading..."
						: `${filteredUsers.length} of ${users.length} account${users.length === 1 ? "" : "s"}`
				}
				action={
					<button
						type="button"
						onClick={() => {
							setCreateError("");
							setCreateOpen(true);
						}}
						className="px-5 py-2.5 rounded-[12px] bg-[#1A1A1A] text-white text-sm font-semibold hover:bg-black cursor-pointer"
					>
						+ Create user
					</button>
				}
			/>

			<div className="flex flex-wrap items-center justify-between gap-3 mb-5">
				<div className="flex flex-wrap items-center gap-2">
					<div className="inline-flex flex-wrap rounded-[14px] bg-white p-1 border border-[#E5E5E5]">
						{(["ALL", ...ROLES] as RoleFilter[]).map((role) => (
							<button
								key={role}
								type="button"
								onClick={() => setRoleFilter(role)}
								className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer ${
									roleFilter === role
										? "bg-[#1A1A1A] text-white"
										: "text-[#1A1A1A]/70 hover:text-[#1A1A1A]"
								}`}
							>
								{role === "ALL" ? "All roles" : formatRoleLabel(role)}
							</button>
						))}
					</div>

					<select
						value={activeFilter}
						onChange={(e) => setActiveFilter(e.target.value as ActiveFilter)}
						aria-label="Filter by account status"
						className="h-10 rounded-[12px] bg-white border border-[#E5E5E5] px-3 text-xs font-semibold outline-none focus:border-[#1A1A1A]"
					>
						<option value="ALL">All statuses</option>
						<option value="ACTIVE">Active only</option>
						<option value="DISABLED">Disabled only</option>
					</select>
				</div>

				<input
					type="search"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					placeholder="Search name, email, department..."
					className="h-10 w-full sm:w-64 rounded-[12px] bg-white border border-[#E5E5E5] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
				/>
			</div>

			{feedback && (
				<div
					className={`mb-4 px-4 py-3 rounded-[14px] text-sm font-medium border flex items-center justify-between gap-3 ${
						feedback.type === "success"
							? "bg-emerald-50 text-emerald-800 border-emerald-200"
							: "bg-red-50 text-red-700 border-red-200"
					}`}
				>
					<span>{feedback.text}</span>
					<button
						type="button"
						onClick={() => setFeedback(null)}
						className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
					>
						✕
					</button>
				</div>
			)}

			<div className="flex-1 min-h-0 overflow-y-auto pr-1">
				{loading ? (
					<p className="text-[#1A1A1A]/70">Loading user accounts...</p>
				) : error ? (
					<p className="text-red-600">{error}</p>
				) : filteredUsers.length === 0 ? (
					<div className="bg-white rounded-[24px] p-10 text-center border border-[#EDEDED]">
						<h2 className="text-lg font-semibold text-[#1A1A1A]">
							No users match your filters
						</h2>
					</div>
				) : (
					<div className="space-y-3">
						{filteredUsers.map((account) => {
							const isSelf = isSameUser(currentUser?.id, account.id);
							const isDeleting = deletingId === account.id;

							return (
								<div
									key={account.id}
									className="bg-white rounded-[20px] p-5 border border-[#EDEDED] flex flex-wrap items-center justify-between gap-4"
								>
									<div className="flex items-center gap-3.5 min-w-0 flex-1">
										<div className="w-11 h-11 rounded-full bg-[#1A1A1A] text-white flex items-center justify-center text-sm font-bold shrink-0">
											{userInitials(account)}
										</div>
										<div className="min-w-0">
											<div className="flex flex-wrap items-center gap-2">
												<p className="text-sm font-bold text-[#1A1A1A] truncate">
													{userDisplayName(account)}
												</p>
												{isSelf && (
													<span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EDEDED] text-[#1A1A1A]">
														You
													</span>
												)}
												<span
													className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${roleBadgeStyle(
														account.role
													)}`}
												>
													{formatRoleLabel(account.role)}
												</span>
												<span
													className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
														account.active
															? "bg-emerald-50 text-emerald-700 border-emerald-200"
															: "bg-red-50 text-red-700 border-red-200"
													}`}
												>
													{account.active ? "Active" : "Disabled"}
												</span>
											</div>
											<p className="text-xs text-[#1A1A1A]/65 truncate mt-0.5">
												{account.email}
												{account.department || account.jobTitle
													? ` · ${[account.jobTitle, account.department]
															.filter(Boolean)
															.join(" @ ")}`
													: ""}
											</p>
											<p className="text-[11px] text-[#1A1A1A]/45 mt-0.5">
												Joined {new Date(account.createdAt).toLocaleDateString()}
												{account.lastLoginAt
													? ` · Last login ${new Date(
															account.lastLoginAt
														).toLocaleString()}`
													: ""}
											</p>
										</div>
									</div>

									<div className="flex items-center gap-2 shrink-0">
										<button
											type="button"
											onClick={() => openEditModal(account)}
											className="px-3.5 py-2 rounded-[10px] bg-[#EDEDED] hover:bg-[#DFDFDF] text-xs font-semibold text-[#1A1A1A] cursor-pointer"
										>
											Edit
										</button>

										{!isSelf &&
											(confirmDeleteId === account.id ? (
												<div className="flex items-center gap-1.5">
													<button
														type="button"
														disabled={isDeleting}
														onClick={() => void handleDelete(account)}
														className="px-3 py-2 rounded-[10px] bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
													>
														{isDeleting ? "Deleting..." : "Confirm delete"}
													</button>
													<button
														type="button"
														onClick={() => setConfirmDeleteId(null)}
														className="px-2.5 py-2 rounded-[10px] bg-[#F5F5F5] text-xs font-medium cursor-pointer"
													>
														Cancel
													</button>
												</div>
											) : (
												<button
													type="button"
													onClick={() => setConfirmDeleteId(account.id)}
													className="px-3.5 py-2 rounded-[10px] border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold cursor-pointer"
												>
													Delete
												</button>
											))}
									</div>
								</div>
							);
						})}
					</div>
				)}
			</div>

			{/* Create User Modal */}
			{createOpen &&
				createPortal(
					<div
						onClick={() => {
							if (!creating) setCreateOpen(false);
						}}
						className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
					>
						<div
							role="dialog"
							aria-modal="true"
							onClick={(e) => e.stopPropagation()}
							className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-8 rounded-[24px] sm:rounded-[30px] bg-white"
						>
							<button
								type="button"
								disabled={creating}
								onClick={() => setCreateOpen(false)}
								aria-label="Close"
								className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#EDEDED] hover:bg-[#D9D9D9] disabled:opacity-50 cursor-pointer"
							>
								✕
							</button>

							<h2 className="text-2xl font-bold text-[#1A1A1A] pr-10">
								Create user account
							</h2>

							<form onSubmit={handleCreateSubmit} className="mt-6 space-y-4">
								<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
									<div>
										<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
											First Name *
										</label>
										<input
											type="text"
											required
											maxLength={100}
											value={createForm.firstName}
											onChange={(e) =>
												setCreateForm((prev) => ({
													...prev,
													firstName: e.target.value,
												}))
											}
											className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
										/>
									</div>

									<div>
										<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
											Last Name *
										</label>
										<input
											type="text"
											required
											maxLength={100}
											value={createForm.lastName}
											onChange={(e) =>
												setCreateForm((prev) => ({
													...prev,
													lastName: e.target.value,
												}))
											}
											className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
										/>
									</div>
								</div>

								<div>
									<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
										Email *
									</label>
									<input
										type="email"
										required
										value={createForm.email}
										onChange={(e) =>
											setCreateForm((prev) => ({
												...prev,
												email: e.target.value,
											}))
										}
										className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
									/>
								</div>

								<div>
									<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
										Temporary Password (min 6 chars) *
									</label>
									<input
										type="password"
										required
										minLength={6}
										value={createForm.password}
										onChange={(e) =>
											setCreateForm((prev) => ({
												...prev,
												password: e.target.value,
											}))
										}
										className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
									/>
								</div>

								<div>
									<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
										Role *
									</label>
									<select
										value={createForm.role}
										onChange={(e) =>
											setCreateForm((prev) => ({
												...prev,
												role: e.target.value as UserRole,
											}))
										}
										className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3 text-sm bg-white outline-none focus:border-[#1A1A1A]"
									>
										{ROLES.map((role) => (
											<option key={role} value={role}>
												{formatRoleLabel(role)}
											</option>
										))}
									</select>
								</div>

								{createError && (
									<p className="text-sm text-red-600">{createError}</p>
								)}

								<div className="flex justify-end gap-2 pt-2">
									<button
										type="button"
										onClick={() => setCreateOpen(false)}
										className="px-5 py-2.5 rounded-[12px] bg-[#EDEDED] hover:bg-[#DFDFDF] text-sm font-semibold text-[#1A1A1A] cursor-pointer"
									>
										Cancel
									</button>
									<button
										type="submit"
										disabled={creating}
										className="px-6 py-2.5 rounded-[12px] bg-[#1A1A1A] hover:bg-black text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
									>
										{creating ? "Creating..." : "Create user"}
									</button>
								</div>
							</form>
						</div>
					</div>,
					document.body
				)}

			{/* Edit User Modal */}
			{editingUser &&
				createPortal(
					<div
						onClick={() => {
							if (!savingEdit) setEditingUser(null);
						}}
						className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
					>
						<div
							role="dialog"
							aria-modal="true"
							onClick={(e) => e.stopPropagation()}
							className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-8 rounded-[24px] sm:rounded-[30px] bg-white"
						>
							<button
								type="button"
								disabled={savingEdit}
								onClick={() => setEditingUser(null)}
								aria-label="Close"
								className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#EDEDED] hover:bg-[#D9D9D9] disabled:opacity-50 cursor-pointer"
							>
								✕
							</button>

							<h2 className="text-2xl font-bold text-[#1A1A1A] pr-10">
								Edit account
							</h2>
							<p className="text-xs text-[#1A1A1A]/65 mt-1">
								{userDisplayName(editingUser)} ({editingUser.email})
							</p>

							<form onSubmit={handleEditSubmit} className="mt-6 space-y-4">
								{(() => {
									const editingSelf = isSameUser(currentUser?.id, editingUser.id);
									return (
										<>
											<div>
												<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
													Role
												</label>
												<select
													value={editForm.role}
													disabled={editingSelf}
													onChange={(e) =>
														setEditForm((prev) => ({
															...prev,
															role: e.target.value as UserRole,
														}))
													}
													className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3 text-sm bg-white outline-none focus:border-[#1A1A1A] disabled:bg-[#F5F5F5] disabled:text-[#1A1A1A]/50 disabled:cursor-not-allowed"
												>
													{ROLES.map((role) => (
														<option key={role} value={role}>
															{formatRoleLabel(role)}
														</option>
													))}
												</select>
											</div>

											<div className="flex items-center justify-between p-3.5 rounded-[12px] bg-[#F5F5F5]">
												<div>
													<p className="text-sm font-semibold text-[#1A1A1A]">
														Account active
													</p>
													<p className="text-xs text-[#1A1A1A]/60">
														{editingSelf
															? "You cannot change your own role or deactivate your own account."
															: "Disabled accounts cannot log in."}
													</p>
												</div>
												<input
													type="checkbox"
													checked={editForm.active}
													disabled={editingSelf}
													onChange={(e) =>
														setEditForm((prev) => ({
															...prev,
															active: e.target.checked,
														}))
													}
													className="w-5 h-5 accent-[#1A1A1A] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
												/>
											</div>
										</>
									);
								})()}

								<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
									<div>
										<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
											Department
										</label>
										<input
											type="text"
											value={editForm.department}
											onChange={(e) =>
												setEditForm((prev) => ({
													...prev,
													department: e.target.value,
												}))
											}
											placeholder="e.g. Engineering"
											className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
										/>
									</div>

									<div>
										<label className="block text-xs font-semibold uppercase tracking-wide text-[#1A1A1A]/70 mb-1.5">
											Job Title
										</label>
										<input
											type="text"
											value={editForm.jobTitle}
											onChange={(e) =>
												setEditForm((prev) => ({
													...prev,
													jobTitle: e.target.value,
												}))
											}
											placeholder="e.g. Talent Lead"
											className="w-full h-11 rounded-[12px] border border-[#DEDEDE] px-3.5 text-sm outline-none focus:border-[#1A1A1A]"
										/>
									</div>
								</div>

								{editError && <p className="text-sm text-red-600">{editError}</p>}

								<div className="flex justify-end gap-2 pt-2">
									<button
										type="button"
										onClick={() => setEditingUser(null)}
										className="px-5 py-2.5 rounded-[12px] bg-[#EDEDED] hover:bg-[#DFDFDF] text-sm font-semibold text-[#1A1A1A] cursor-pointer"
									>
										Cancel
									</button>
									<button
										type="submit"
										disabled={savingEdit}
										className="px-6 py-2.5 rounded-[12px] bg-[#1A1A1A] hover:bg-black text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
									>
										{savingEdit ? "Saving..." : "Save changes"}
									</button>
								</div>
							</form>
						</div>
					</div>,
					document.body
				)}
		</div>
	);
}
