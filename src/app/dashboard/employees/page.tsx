"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Mail, Phone, Plus, Search, Users } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Avatar, Drawer, EmptyState, Modal, PageSkeleton, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { formatDateKey, formatINR, formatTimeIST } from "@/lib/time";
import { DEPARTMENTS, ROLE_LABELS, type Role } from "@/lib/types";
import { safeJsonParse } from "@/lib/utils";

interface EmployeeRow {
  id: string;
  empCode: string;
  name: string;
  email: string;
  phone: string | null;
  whatsappPhone: string | null;
  role: Role;
  designation: string;
  department: string;
  bio: string | null;
  avatarUrl: string | null;
  joiningDate: string;
  employmentType: string;
  workLocation: string;
  monthlySalary?: number | null;
  emergencyContact: string | null;
  skillsJson: string;
  isActive: boolean;
  reportingManager?: { id: string; name: string; designation: string } | null;
  todayAttendance?: { status: string; checkInTime: string | null; workMode: string } | null;
}

export default function EmployeesPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [canViewSalary, setCanViewSalary] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [dept, setDept] = useState("ALL");

  const [selected, setSelected] = useState<EmployeeRow | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editForm, setEditForm] = useState({
    role: "EMPLOYEE" as Role,
    designation: "",
    department: "",
    monthlySalary: "",
    isActive: true,
    resetPassword: "",
  });

  const [newEmp, setNewEmp] = useState({
    empCode: "",
    name: "",
    email: "",
    phone: "",
    role: "EMPLOYEE" as Role,
    designation: "",
    department: "SEO & Local Search",
    joiningDate: new Date().toISOString().slice(0, 10),
    monthlySalary: "",
    password: "",
  });

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (dept !== "ALL") qs.set("department", dept);
      if (search.trim()) qs.set("search", search.trim());
      if (can("employees.manage")) qs.set("includeInactive", "true");
      const res = await fetch(`/api/employees?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setEmployees(d.employees || []);
        setCanViewSalary(Boolean(d.canViewSalary));
        setCanManage(Boolean(d.canManage));
      }
    } finally {
      setLoading(false);
    }
  }, [dept, search, can]);

  useEffect(() => {
    load();
  }, [load]);

  const openProfile = (emp: EmployeeRow) => {
    setSelected(emp);
    setEditForm({
      role: emp.role,
      designation: emp.designation,
      department: emp.department,
      monthlySalary: emp.monthlySalary != null ? String(emp.monthlySalary) : "",
      isActive: emp.isActive,
      resetPassword: "",
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setEditBusy(true);
    try {
      const payload: Record<string, unknown> = {
        role: editForm.role,
        designation: editForm.designation,
        department: editForm.department,
        isActive: editForm.isActive,
      };
      if (canViewSalary) {
        payload.monthlySalary = editForm.monthlySalary ? Number(editForm.monthlySalary) : null;
      }
      if (editForm.resetPassword.trim().length >= 8) {
        payload.resetPassword = editForm.resetPassword.trim();
      }
      const res = await fetch(`/api/employees/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) return toast.error("Update failed", json.error);
      toast.success("Employee profile updated");
      setSelected(null);
      load();
    } finally {
      setEditBusy(false);
    }
  };

  const handleAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/employees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...newEmp,
        monthlySalary: newEmp.monthlySalary ? Number(newEmp.monthlySalary) : null,
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Could not add employee", json.error);
    toast.success("Employee added", `${json.employee.name} (${json.employee.empCode}) created.`);
    setAddOpen(false);
    setNewEmp({
      empCode: "",
      name: "",
      email: "",
      phone: "",
      role: "EMPLOYEE",
      designation: "",
      department: "SEO & Local Search",
      joiningDate: new Date().toISOString().slice(0, 10),
      monthlySalary: "",
      password: "",
    });
    load();
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">Team &amp; Employee Profiles</h1>
          <p className="text-sm text-ink-muted mt-1">
            {employees.length} team member(s) across IDM Smart Tech departments.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-4 py-2.5 text-xs font-semibold text-white transition-transform active:scale-[0.96] self-start"
          >
            <Plus className="h-4 w-4 text-gold-500" />
            Add Employee
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="card-surface p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, code, designation, or email..."
            className="w-full rounded-xl border border-line bg-white pl-9 pr-3 py-2 text-xs text-ink focus:border-navy-900 focus:outline-none"
          />
        </div>
        <select
          value={dept}
          onChange={(e) => setDept(e.target.value)}
          className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-medium text-ink focus:border-navy-900 focus:outline-none sm:w-56"
        >
          <option value="ALL">All Departments</option>
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
      </div>

      {/* Directory Grid */}
      {employees.length === 0 ? (
        <div className="card-surface">
          <EmptyState icon={<Users className="h-5 w-5" />} title="No matching employees" description="Try clearing your search or department filter." />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {employees.map((emp) => (
            <button
              key={emp.id}
              type="button"
              onClick={() => openProfile(emp)}
              className="card-interactive p-5 text-left flex flex-col gap-4 w-full"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar name={emp.name} src={emp.avatarUrl} size="lg" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-navy-900 truncate">{emp.name}</p>
                    <p className="text-xs text-ink-muted truncate">{emp.designation}</p>
                    <p className="text-[11px] font-mono text-slate-400 mt-0.5">{emp.empCode}</p>
                  </div>
                </div>
                <StatusBadge status={emp.role} label={ROLE_LABELS[emp.role]} />
              </div>

              <div className="flex items-center justify-between text-xs pt-3 border-t border-line">
                <span className="text-ink-muted truncate">{emp.department}</span>
                {!emp.isActive ? (
                  <StatusBadge status="CANCELLED" label="Inactive" />
                ) : emp.todayAttendance ? (
                  <StatusBadge status={emp.todayAttendance.status} />
                ) : (
                  <span className="text-[11px] text-slate-400">Not checked in</span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Employee Detail / Edit Drawer */}
      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name || ""}
        subtitle={selected ? `${selected.empCode} · ${selected.designation}` : ""}
      >
        {selected && (
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <Avatar name={selected.name} src={selected.avatarUrl} size="xl" />
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <StatusBadge status={selected.role} label={ROLE_LABELS[selected.role]} />
                  {!selected.isActive && <StatusBadge status="CANCELLED" label="Inactive" />}
                </div>
                <p className="text-xs text-ink-muted mt-1.5">{selected.department} &middot; {selected.workLocation}</p>
                <p className="text-[11px] text-ink-muted mt-0.5 tabular-nums">Joined {formatDateKey(selected.joiningDate)}</p>
              </div>
            </div>

            {selected.bio && (
              <p className="text-xs text-ink-muted leading-relaxed bg-canvas rounded-xl p-3.5 border border-line">
                {selected.bio}
              </p>
            )}

            <div className="grid grid-cols-1 gap-2.5 text-xs">
              <div className="flex items-center gap-2.5 text-ink">
                <Mail className="h-4 w-4 text-ink-muted" />
                <span>{selected.email}</span>
              </div>
              {selected.phone && (
                <div className="flex items-center gap-2.5 text-ink">
                  <Phone className="h-4 w-4 text-ink-muted" />
                  <span className="tabular-nums">{selected.phone}</span>
                </div>
              )}
              {selected.todayAttendance?.checkInTime && (
                <p className="text-ink-muted pt-1">
                  Today: <StatusBadge status={selected.todayAttendance.status} /> &middot; Checked in at{" "}
                  <strong className="text-ink tabular-nums">{formatTimeIST(selected.todayAttendance.checkInTime)}</strong>
                </p>
              )}
              {canViewSalary && selected.monthlySalary != null && (
                <div className="rounded-xl bg-navy-50 border border-navy-100 p-3 flex items-center justify-between mt-1">
                  <span className="text-xs font-medium text-navy-900">Monthly Salary</span>
                  <span className="text-sm font-bold text-navy-900 tabular-nums">{formatINR(selected.monthlySalary)}</span>
                </div>
              )}
            </div>

            {/* Skills */}
            {(() => {
              const skills = safeJsonParse<string[]>(selected.skillsJson, []);
              if (skills.length === 0) return null;
              return (
                <div>
                  <h4 className="text-xs font-semibold text-ink mb-2">Core Expertise</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((s) => (
                      <span key={s} className="rounded-full bg-canvas border border-line px-2.5 py-1 text-[11px] font-medium text-ink">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Admin/Founder Edit Controls */}
            {canManage && (
              <form onSubmit={handleSaveEdit} className="pt-5 border-t border-line space-y-3.5">
                <h4 className="text-xs font-bold text-navy-900">Manage Employee Access &amp; Details</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-ink mb-1">Role</label>
                    <select
                      value={editForm.role}
                      onChange={(e) => setEditForm((p) => ({ ...p, role: e.target.value as Role }))}
                      className="w-full rounded-xl border border-line bg-white px-2.5 py-2 text-xs text-ink"
                    >
                      <option value="EMPLOYEE">Employee</option>
                      <option value="MANAGER">Manager</option>
                      <option value="FOUNDER">Founder</option>
                      {user?.role === "ADMIN" && <option value="ADMIN">System Admin</option>}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink mb-1">Department</label>
                    <select
                      value={editForm.department}
                      onChange={(e) => setEditForm((p) => ({ ...p, department: e.target.value }))}
                      className="w-full rounded-xl border border-line bg-white px-2.5 py-2 text-xs text-ink"
                    >
                      {DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink mb-1">Designation</label>
                  <input
                    type="text"
                    value={editForm.designation}
                    onChange={(e) => setEditForm((p) => ({ ...p, designation: e.target.value }))}
                    className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
                  />
                </div>
                {canViewSalary && (
                  <div>
                    <label className="block text-[11px] font-semibold text-ink mb-1">Monthly Salary (INR)</label>
                    <input
                      type="number"
                      min="0"
                      value={editForm.monthlySalary}
                      onChange={(e) => setEditForm((p) => ({ ...p, monthlySalary: e.target.value }))}
                      className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink tabular-nums"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-ink mb-1">Reset Password (Optional, min 8 chars)</label>
                  <input
                    type="password"
                    value={editForm.resetPassword}
                    onChange={(e) => setEditForm((p) => ({ ...p, resetPassword: e.target.value }))}
                    placeholder="Leave blank to keep unchanged"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={editForm.isActive}
                    onChange={(e) => setEditForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="rounded"
                  />
                  Account Active (Uncheck to revoke ERP access immediately)
                </label>
                <button
                  type="submit"
                  disabled={editBusy}
                  className="w-full rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold py-2.5 disabled:opacity-60"
                >
                  {editBusy ? "Saving..." : "Save Changes"}
                </button>
              </form>
            )}
          </div>
        )}
      </Drawer>

      {/* Add Employee Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add New Employee"
        description="Creates an ERP account and initializes annual leave quotas automatically."
      >
        <form onSubmit={handleAddEmployee} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Employee Code</label>
              <input
                type="text"
                required
                placeholder="IDM-010"
                value={newEmp.empCode}
                onChange={(e) => setNewEmp((p) => ({ ...p, empCode: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Full Name</label>
              <input
                type="text"
                required
                value={newEmp.name}
                onChange={(e) => setNewEmp((p) => ({ ...p, name: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Work Email</label>
              <input
                type="email"
                required
                value={newEmp.email}
                onChange={(e) => setNewEmp((p) => ({ ...p, email: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Phone</label>
              <input
                type="text"
                value={newEmp.phone}
                onChange={(e) => setNewEmp((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+91 98480 XXXXX"
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Role</label>
              <select
                value={newEmp.role}
                onChange={(e) => setNewEmp((p) => ({ ...p, role: e.target.value as Role }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs bg-white"
              >
                <option value="EMPLOYEE">Employee</option>
                <option value="MANAGER">Manager</option>
                <option value="FOUNDER">Founder</option>
                {user?.role === "ADMIN" && <option value="ADMIN">Admin</option>}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Department</label>
              <select
                value={newEmp.department}
                onChange={(e) => setNewEmp((p) => ({ ...p, department: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs bg-white"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Designation</label>
              <input
                type="text"
                required
                placeholder="Performance Marketer"
                value={newEmp.designation}
                onChange={(e) => setNewEmp((p) => ({ ...p, designation: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Joining Date</label>
              <input
                type="date"
                required
                value={newEmp.joiningDate}
                onChange={(e) => setNewEmp((p) => ({ ...p, joiningDate: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Monthly Salary (INR)</label>
              <input
                type="number"
                min="0"
                value={newEmp.monthlySalary}
                onChange={(e) => setNewEmp((p) => ({ ...p, monthlySalary: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Initial Password (min 8)</label>
              <input
                type="password"
                required
                minLength={8}
                value={newEmp.password}
                onChange={(e) => setNewEmp((p) => ({ ...p, password: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">
              Cancel
            </button>
            <button type="submit" className="rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold hover:bg-navy-800">
              Create Employee
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
