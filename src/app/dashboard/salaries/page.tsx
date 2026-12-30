"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  Edit3,
  Lock,
  Plus,
  Trash2,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAuth } from "@/components/AuthContext";
import { Avatar, EmptyState, Modal, PageSkeleton, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { formatDateKey, formatINR, getTodayISTKey } from "@/lib/time";
import { csvEscape } from "@/lib/utils";

interface SalaryRow {
  id: string;
  monthKey: string;
  baseSalary: number;
  paidAmount: number;
  dueAmount: number;
  status: string;
  paidDate: string | null;
  paymentMethod: string | null;
  notes: string | null;
  user: {
    id: string;
    empCode: string;
    name: string;
    designation: string;
    department: string;
    avatarUrl: string | null;
  };
}

interface ExpenseRow {
  id: string;
  monthKey: string;
  category: string;
  title: string;
  amount: number;
  status: string;
  notes: string | null;
}

interface SalariesData {
  month: string;
  availableMonths: string[];
  records: SalaryRow[];
  expenses: ExpenseRow[];
  trend: Array<{ month: string; salaries: number; paid: number; due: number; expenses: number }>;
  summary: {
    totalPayroll: number;
    totalPaid: number;
    totalDue: number;
    officeExpensesTotal: number;
    officeExpensesDue: number;
    totalOutflow: number;
    pendingCount: number;
    unsetCount: number;
  };
}

export default function SalariesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isAuthorized = user?.role === "ADMIN" || user?.role === "FOUNDER";

  const [month, setMonth] = useState("2026-11");
  const [data, setData] = useState<SalariesData | null>(null);
  const [loading, setLoading] = useState(true);

  // Edit / Partial Pay Modal
  const [editTarget, setEditTarget] = useState<SalaryRow | null>(null);
  const [editForm, setEditForm] = useState({
    baseSalary: "",
    paidAmount: "",
    paidDate: getTodayISTKey(),
    paymentMethod: "BANK_TRANSFER",
    notes: "",
  });

  // Generate Month Modal
  const [genOpen, setGenOpen] = useState(false);
  const [genMonth, setGenMonth] = useState("2026-12");

  // Add Expense Modal
  const [expOpen, setExpOpen] = useState(false);
  const [expForm, setExpForm] = useState({
    monthKey: "2026-12",
    category: "RENT",
    title: "IDM Smart Tech Office Rent",
    amount: "25000",
    status: "PAID",
    notes: "",
  });

  const load = useCallback(async () => {
    if (!isAuthorized) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`/api/salaries?month=${month}`, { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [isAuthorized, month]);

  useEffect(() => {
    load();
  }, [load]);

  const markPaid = async (row: SalaryRow) => {
    if (row.baseSalary <= 0) {
      openEdit(row);
      return;
    }
    const res = await fetch(`/api/salaries/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markPaid: true, paidDate: getTodayISTKey() }),
    });
    if (!res.ok) return toast.error("Failed to mark paid");
    toast.success("Salary marked paid", `${row.user.name} (${formatINR(row.baseSalary)})`);
    load();
  };

  const openEdit = (row: SalaryRow) => {
    setEditTarget(row);
    setEditForm({
      baseSalary: String(row.baseSalary),
      paidAmount: String(row.paidAmount),
      paidDate: row.paidDate || getTodayISTKey(),
      paymentMethod: row.paymentMethod || "BANK_TRANSFER",
      notes: row.notes || "",
    });
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const res = await fetch(`/api/salaries/${editTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baseSalary: Number(editForm.baseSalary || 0),
        paidAmount: Number(editForm.paidAmount || 0),
        paidDate: Number(editForm.paidAmount) > 0 ? editForm.paidDate : null,
        paymentMethod: Number(editForm.paidAmount) > 0 ? editForm.paymentMethod : null,
        notes: editForm.notes.trim() || null,
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Update failed", json.error);
    toast.success("Salary updated", `${editTarget.user.name} saved.`);
    setEditTarget(null);
    load();
  };

  const handleGenerateMonth = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/salaries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "GENERATE_MONTH", monthKey: genMonth }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Generation failed", json.error);
    toast.success(`Payroll generated for ${genMonth}`, `${json.created} record(s) created.`);
    setGenOpen(false);
    setMonth(genMonth);
    load();
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...expForm, amount: Number(expForm.amount) }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Failed to save expense", json.error);
    toast.success("Expense recorded");
    setExpOpen(false);
    load();
  };

  const toggleExpensePaid = async (exp: ExpenseRow) => {
    const res = await fetch(`/api/expenses/${exp.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: exp.status === "PAID" ? "DUE" : "PAID" }),
    });
    if (res.ok) {
      toast.success("Expense status updated");
      load();
    }
  };

  const deleteExpense = async (id: string) => {
    const res = await fetch(`/api/expenses/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Expense deleted");
      load();
    }
  };

  const exportCSV = () => {
    if (!data) return;
    const headers = ["Month", "Emp ID", "Employee", "Base Salary", "Paid", "Due", "Status", "Paid Date", "Notes"];
    const rows = data.records.map((r) => [
      r.monthKey,
      r.user.empCode,
      r.user.name,
      r.baseSalary,
      r.paidAmount,
      r.dueAmount,
      r.status,
      r.paidDate || "",
      r.notes || "",
    ]);
    const csv = [headers, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `idm-salaries-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isAuthorized) {
    return (
      <div className="card-surface p-10">
        <EmptyState
          icon={<Lock className="h-5 w-5" />}
          title="Restricted to Founders & Admin"
          description="Salary records and office overhead financials are confidential and accessible only to Founders and System Administrators."
        />
      </div>
    );
  }

  if (loading || !data) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">Salaries &amp; Office Expenses</h1>
          <p className="text-sm text-ink-muted mt-1">
            Confidential payroll ledger (Founders &amp; Admin only) synced directly from your Excel <span className="font-mono text-xs">SALARYS</span> sheet.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink"
          >
            {data.availableMonths.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
            <option value="ALL">All Months</option>
          </select>
          <button
            type="button"
            onClick={() => setGenOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white hover:bg-canvas px-3 py-2 text-xs font-semibold text-ink"
          >
            <Plus className="h-3.5 w-3.5 text-navy-700" />
            New Month Sheet
          </button>
          <button
            type="button"
            onClick={exportCSV}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Download className="h-3.5 w-3.5 text-gold-500" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Total Payroll</p>
          <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{formatINR(data.summary.totalPayroll)}</p>
          <p className="text-xs text-ink-muted mt-1">{data.summary.unsetCount} staff salary not yet set</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Salaries Paid</p>
          <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-1.5">{formatINR(data.summary.totalPaid)}</p>
          <p className="text-xs text-ink-muted mt-1">Completed transfers</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Salaries Due</p>
          <p className="text-2xl font-bold text-rose-700 tabular-nums mt-1.5">{formatINR(data.summary.totalDue)}</p>
          <p className="text-xs text-rose-700/80 mt-1">{data.summary.pendingCount} pending salary payout(s)</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Rent &amp; Utilities</p>
          <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{formatINR(data.summary.officeExpensesTotal)}</p>
          <p className="text-xs text-ink-muted mt-1">Total outflow: {formatINR(data.summary.totalOutflow)}</p>
        </div>
      </div>

      {/* Employee Salaries Table */}
      <div className="card-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-navy-900">Employee Payroll ({data.records.length})</h2>
            <p className="text-xs text-ink-muted">Exact salary entries for {month === "ALL" ? "all recorded months" : month}</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                <th className="py-3 px-5">Employee</th>
                <th className="py-3 px-3">Month</th>
                <th className="py-3 px-3 text-right">Salary</th>
                <th className="py-3 px-3 text-right">Paid</th>
                <th className="py-3 px-3 text-right">Due</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line tabular-nums">
              {data.records.map((r) => (
                <tr key={r.id} className="hover:bg-canvas/50">
                  <td className="py-3 px-5">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={r.user.name} src={r.user.avatarUrl} size="sm" />
                      <div>
                        <p className="font-semibold text-ink">{r.user.name}</p>
                        <p className="text-[11px] text-ink-muted">
                          <span className="font-mono">{r.user.empCode}</span> &middot; {r.user.designation}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono text-ink-muted">{r.monthKey}</td>
                  <td className="py-3 px-3 text-right font-semibold text-ink">
                    {r.baseSalary > 0 ? formatINR(r.baseSalary) : <span className="text-slate-400">Not set</span>}
                  </td>
                  <td className="py-3 px-3 text-right text-emerald-700 font-semibold">
                    {r.paidAmount > 0 ? formatINR(r.paidAmount) : "—"}
                  </td>
                  <td className={`py-3 px-3 text-right font-bold ${r.dueAmount > 0 ? "text-rose-700" : "text-ink-muted"}`}>
                    {r.dueAmount > 0 ? formatINR(r.dueAmount) : "₹0"}
                  </td>
                  <td className="py-3 px-3">
                    <StatusBadge
                      status={r.baseSalary === 0 ? "DRAFT" : r.status}
                      label={r.baseSalary === 0 ? "Unset" : r.status === "PAID" ? "Paid" : r.status === "PARTIAL" ? "Partial" : "Due"}
                    />
                  </td>
                  <td className="py-3 px-5">
                    <div className="flex items-center justify-end gap-1.5">
                      {r.status !== "PAID" && r.baseSalary > 0 && (
                        <button
                          type="button"
                          onClick={() => markPaid(r)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Mark Paid
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-white hover:bg-canvas px-2.5 py-1 text-[11px] font-semibold text-navy-900"
                      >
                        <Edit3 className="h-3 w-3" />
                        Edit
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Grid: Office Expenses + Outflow Chart */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 card-surface overflow-hidden">
          <div className="px-5 py-4 border-b border-line flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-navy-900">Office Rent &amp; Utility Bills</h2>
              <p className="text-xs text-ink-muted">Exact overhead recorded for {month === "ALL" ? "all months" : month}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setExpForm((p) => ({ ...p, monthKey: month === "ALL" ? "2026-12" : month }));
                setExpOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-white hover:bg-canvas px-3 py-1.5 text-xs font-semibold text-navy-900"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Expense
            </button>
          </div>
          {data.expenses.length === 0 ? (
            <EmptyState
              icon={<Wallet className="h-5 w-5" />}
              title="No expenses logged for this month"
              description="Click Add Expense to record rent, electricity, or software bills."
            />
          ) : (
            <div className="divide-y divide-line text-xs tabular-nums">
              {data.expenses.map((e) => (
                <div key={e.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-ink">{e.title}</p>
                    <p className="text-[11px] text-ink-muted">{e.monthKey} &middot; {e.category}</p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-bold text-navy-900">{formatINR(e.amount)}</span>
                    <button type="button" onClick={() => toggleExpensePaid(e)}>
                      <StatusBadge status={e.status} />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteExpense(e.id)}
                      aria-label={`Delete ${e.title}`}
                      className="text-slate-400 hover:text-rose-600 p-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 card-surface p-5">
          <h2 className="text-sm font-bold text-navy-900 mb-3">Payroll vs. Office Expenses</h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eceae3" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#525c6c" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#525c6c" }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                <Tooltip
                  content={({ active, payload, label }) =>
                    active && payload?.length ? (
                      <div className="rounded-xl bg-white border border-line p-2.5 shadow-lg text-xs tabular-nums">
                        <p className="font-bold text-navy-900 mb-1">{label}</p>
                        {payload.map((p) => (
                          <p key={String(p.dataKey)}>{p.name}: <strong>{formatINR(Number(p.value || 0))}</strong></p>
                        ))}
                      </div>
                    ) : null
                  }
                />
                <Bar dataKey="paid" name="Salaries Paid" fill="#041E42" radius={[6, 6, 0, 0]} />
                <Bar dataKey="due" name="Salaries Due" fill="#e11d48" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expenses" name="Office Exp." fill="#FFD100" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {data.records.some((r) => r.paidDate) && (
            <p className="text-[11px] text-ink-muted mt-3">
              Last paid date: <strong className="text-ink">{formatDateKey(data.records.find((r) => r.paidDate)?.paidDate)}</strong>
            </p>
          )}
        </div>
      </div>

      {/* Edit / Partial Pay Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Salary — ${editTarget?.user.name || ""}`}
        description={editTarget ? `${editTarget.user.empCode} · ${editTarget.monthKey}` : ""}
        maxWidth="max-w-md"
      >
        <form onSubmit={saveEdit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Base Salary (INR)</label>
              <input
                type="number"
                min="0"
                required
                value={editForm.baseSalary}
                onChange={(e) => setEditForm((p) => ({ ...p, baseSalary: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Paid Amount (INR)</label>
              <input
                type="number"
                min="0"
                required
                value={editForm.paidAmount}
                onChange={(e) => setEditForm((p) => ({ ...p, paidAmount: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Paid Date</label>
              <input
                type="date"
                value={editForm.paidDate}
                onChange={(e) => setEditForm((p) => ({ ...p, paidDate: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Method</label>
              <select
                value={editForm.paymentMethod}
                onChange={(e) => setEditForm((p) => ({ ...p, paymentMethod: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
              >
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="NEFT_RTGS">NEFT / RTGS</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Notes</label>
            <input
              type="text"
              value={editForm.notes}
              onChange={(e) => setEditForm((p) => ({ ...p, notes: e.target.value }))}
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditTarget(null)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">Cancel</button>
            <button type="submit" className="rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold">Save Salary</button>
          </div>
        </form>
      </Modal>

      {/* Generate Month Sheet Modal */}
      <Modal open={genOpen} onClose={() => setGenOpen(false)} title="Generate Monthly Payroll Sheet" maxWidth="max-w-sm">
        <form onSubmit={handleGenerateMonth} className="space-y-4">
          <p className="text-xs text-ink-muted">
            Creates pending salary entries for all active staff based on their current base salary.
          </p>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Month (YYYY-MM)</label>
            <input
              type="month"
              required
              value={genMonth}
              onChange={(e) => setGenMonth(e.target.value)}
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setGenOpen(false)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">Cancel</button>
            <button type="submit" className="rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold">Generate Sheet</button>
          </div>
        </form>
      </Modal>

      {/* Add Office Expense Modal */}
      <Modal open={expOpen} onClose={() => setExpOpen(false)} title="Add Office Expense" maxWidth="max-w-md">
        <form onSubmit={handleAddExpense} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Month</label>
              <input
                type="month"
                required
                value={expForm.monthKey}
                onChange={(e) => setExpForm((p) => ({ ...p, monthKey: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Category</label>
              <select
                value={expForm.category}
                onChange={(e) => setExpForm((p) => ({ ...p, category: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
              >
                <option value="RENT">Office Rent</option>
                <option value="UTILITY">Utility Bills</option>
                <option value="SOFTWARE">Software / Tools</option>
                <option value="MARKETING">Marketing</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Description</label>
            <input
              type="text"
              required
              value={expForm.title}
              onChange={(e) => setExpForm((p) => ({ ...p, title: e.target.value }))}
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Amount (INR)</label>
              <input
                type="number"
                min="1"
                required
                value={expForm.amount}
                onChange={(e) => setExpForm((p) => ({ ...p, amount: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Status</label>
              <select
                value={expForm.status}
                onChange={(e) => setExpForm((p) => ({ ...p, status: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
              >
                <option value="PAID">Paid</option>
                <option value="DUE">Due</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExpOpen(false)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">Cancel</button>
            <button type="submit" className="rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold">Save Expense</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
