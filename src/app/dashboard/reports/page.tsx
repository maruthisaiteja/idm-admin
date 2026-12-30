"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Printer, RotateCcw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { EmptyState, PageSkeleton, StatusBadge } from "@/components/ui";
import { formatDateKey, formatINR } from "@/lib/time";
import { DEPARTMENTS } from "@/lib/types";
import { csvEscape } from "@/lib/utils";

interface ReportData {
  generatedAtIST?: string;
  staffList: Array<{ id: string; empCode: string; name: string; department: string }>;
  finance: {
    totalBilled: number;
    totalCollected: number;
    totalDue: number;
    collectionRate: number;
    invoiceCount: number;
    receiptsCount?: number;
    paymentsByMethod?: Array<{ method: string; count: number; amount: number }>;
    byMonth: Array<{ month: string; billed: number; collected: number; due: number; count: number }>;
    byService: Array<{ service: string; billed: number; collected: number; due: number; count: number }>;
    byStatus: Array<{ status: string; count: number; amount: number }>;
    overhead: {
      canView: boolean;
      salaryExpenseTotal: number;
      salaryPaidTotal: number;
      salaryDueTotal: number;
      officeExpenseTotal: number;
      totalExpenses: number;
      netSurplus: number;
      expenses: Array<{ id: string; monthKey: string; category: string; title: string; amount: number; status: string }>;
    };
    ledger: Array<{
      id: string;
      invoiceNumber: string;
      clientName: string;
      clientCode: string;
      service: string;
      issueDate: string;
      dueDate: string;
      totalAmount: number;
      paidAmount: number;
      balanceDue: number;
      status: string;
    }>;
  };
  attendance: {
    workingDays: number;
    rows: Array<{
      id: string;
      empCode: string;
      name: string;
      department: string;
      workingDays: number;
      present: number;
      late: number;
      halfDay: number;
      onLeave: number;
      absent: number;
      workHours: number;
      attendanceRate: number;
    }>;
  };
  leaves: {
    totalRequests: number;
    byType: Array<{ type: string; days: number }>;
    byStatus: Array<{ status: string; count: number }>;
    balances: Array<{
      id: string;
      empCode: string;
      name: string;
      department: string;
      CL: { remaining: number; allocated: number };
      SL: { remaining: number; allocated: number };
      EL: { remaining: number; allocated: number };
      WFH: { remaining: number; allocated: number };
    }>;
  };
  quotations: {
    totalCount: number;
    totalQuotedValue: number;
    wonCount: number;
    wonValue: number;
    conversionRate: number;
    byStatus: Array<{ status: string; count: number; value: number }>;
  };
}

export default function ReportsPage() {
  const [tab, setTab] = useState<"finance" | "attendance" | "leaves" | "pnl">("finance");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [service, setService] = useState("ALL");
  const [invoiceStatus, setInvoiceStatus] = useState("ALL");
  const [department, setDepartment] = useState("ALL");
  const [employeeId, setEmployeeId] = useState("ALL");
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const activePreset =
    !from && !to
      ? "ALL"
      : from === "2026-11-01" && to === "2026-11-30"
      ? "NOV"
      : from === "2026-12-01" && to === "2026-12-31"
      ? "DEC"
      : from === "2026-10-01" && to === "2026-12-31"
      ? "Q4"
      : null;

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (from) qs.set("from", from);
      if (to) qs.set("to", to);
      if (service !== "ALL") qs.set("service", service);
      if (invoiceStatus !== "ALL") qs.set("invoiceStatus", invoiceStatus);
      if (department !== "ALL") qs.set("department", department);
      if (employeeId !== "ALL") qs.set("employeeId", employeeId);
      const res = await fetch(`/api/reports?${qs.toString()}`, { cache: "no-store", signal });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error || "Unable to load report data. Please try again.");
        return;
      }
      setData(await res.json());
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("Network error while generating report. Please retry.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [from, to, service, invoiceStatus, department, employeeId]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const applyPreset = (preset: "ALL" | "NOV" | "DEC" | "Q4") => {
    if (preset === "ALL") {
      setFrom("");
      setTo("");
    } else if (preset === "NOV") {
      setFrom("2026-11-01");
      setTo("2026-11-30");
    } else if (preset === "DEC") {
      setFrom("2026-12-01");
      setTo("2026-12-31");
    } else if (preset === "Q4") {
      setFrom("2026-10-01");
      setTo("2026-12-31");
    }
  };

  const resetFilters = () => {
    setFrom("");
    setTo("");
    setService("ALL");
    setInvoiceStatus("ALL");
    setDepartment("ALL");
    setEmployeeId("ALL");
  };

  const exportCSV = () => {
    if (!data) return;
    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];
    let filename = `idm-report-${tab}.csv`;

    if (tab === "finance") {
      headers = ["Invoice #", "Client", "Service", "Issue Date", "Due Date", "Total", "Collected", "Balance Due", "Status"];
      rows = data.finance.ledger.map((r) => [
        r.invoiceNumber,
        r.clientName,
        r.service,
        r.issueDate,
        r.dueDate,
        r.totalAmount,
        r.paidAmount,
        r.balanceDue,
        r.status,
      ]);
    } else if (tab === "pnl") {
      headers = ["Section", "Item / Month", "Category / Metric", "Amount (INR)", "Status / Notes"];
      rows = [
        ["Summary", "Collected Revenue", "Inflow", data.finance.totalCollected, `${data.finance.invoiceCount} invoice(s)`],
        ...(data.finance.overhead.canView
          ? [
              ["Summary", "Salaries Recorded", "Payroll", data.finance.overhead.salaryExpenseTotal, `Paid ${data.finance.overhead.salaryPaidTotal} / Due ${data.finance.overhead.salaryDueTotal}`],
              ["Summary", "Office Rent & Utilities", "Overhead", data.finance.overhead.officeExpenseTotal, `${data.finance.overhead.expenses.length} item(s)`],
              ["Summary", "Net Cash Surplus", "Net P&L", data.finance.overhead.netSurplus, data.finance.overhead.netSurplus >= 0 ? "SURPLUS" : "DEFICIT"],
              ...data.finance.overhead.expenses.map((e) => ["Office Expense", e.title, `${e.monthKey} · ${e.category}`, e.amount, e.status]),
            ]
          : []),
        ["Quotations", "Total Quoted Pipeline", `${data.quotations.totalCount} quote(s)`, data.quotations.totalQuotedValue, `Won ${data.quotations.wonCount} (${data.quotations.conversionRate}%)`],
        ["Quotations", "Won / Converted Value", "Converted", data.quotations.wonValue, "ACCEPTED/CONVERTED"],
      ];
    } else if (tab === "attendance") {
      headers = ["Emp ID", "Name", "Department", "Working Days", "Present", "Late", "Half Day", "Leave", "Absent", "Hours", "Rate %"];
      rows = data.attendance.rows.map((r) => [
        r.empCode,
        r.name,
        r.department,
        r.workingDays,
        r.present,
        r.late,
        r.halfDay,
        r.onLeave,
        r.absent,
        r.workHours,
        r.attendanceRate,
      ]);
    } else {
      headers = ["Emp ID", "Name", "Department", "CL Left", "SL Left", "EL Left", "WFH Left"];
      rows = data.leaves.balances.map((r) => [
        r.empCode,
        r.name,
        r.department,
        r.CL.remaining,
        r.SL.remaining,
        r.EL.remaining,
        r.WFH.remaining,
      ]);
    }

    const csv = [headers, ...rows].map((row) => row.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !data) return <PageSkeleton />;
  if (error && !data) {
    return (
      <div className="card-surface p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-rose-700">{error}</p>
        <button
          type="button"
          onClick={() => load()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-4 py-2 text-xs font-semibold text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Retry Report
        </button>
      </div>
    );
  }
  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Executive Print Header */}
      <div className="hidden print:flex items-center justify-between border-b-2 border-navy-900 pb-4 mb-4">
        <div className="flex items-center gap-3">
          <img src="/logo/idm-logo.jpg" alt="IDM Smart Tech" className="h-12 w-12 rounded-lg object-cover" />
          <div>
            <p className="text-lg font-bold text-navy-900">IDM Smart Tech — Executive Report</p>
            <p className="text-xs text-ink-muted">
              Scope: {tab.toUpperCase()} &middot; Range: {from || "All Time"} to {to || "Latest"} &middot; Service: {service}
            </p>
          </div>
        </div>
        <div className="text-right text-[11px] text-ink-muted">
          <p className="font-semibold text-navy-900">Generated (IST)</p>
          <p>{data.generatedAtIST || "Live"}</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">Reports &amp; Live Analytics</h1>
          <p className="text-sm text-ink-muted mt-1">
            Generate accurate, multi-filtered reports across Accounts, Attendance, Leaves, Quotations &amp; Overhead P&amp;L.
            {loading && <span className="ml-2 text-xs font-semibold text-navy-700">Updating report...</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportCSV}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white hover:bg-canvas px-3.5 py-2 text-xs font-semibold text-ink"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Printer className="h-3.5 w-3.5 text-gold-500" />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Global Dynamic Filter Bar */}
      <div className="card-surface p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: "All Time", id: "ALL" as const },
              { label: "Nov 2026", id: "NOV" as const },
              { label: "Dec 2026", id: "DEC" as const },
              { label: "Q4 2026", id: "Q4" as const },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  activePreset === p.id
                    ? "bg-navy-900 border-navy-900 text-white"
                    : "bg-canvas hover:bg-navy-50 border-line text-navy-900"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted hover:text-ink"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Filters
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div>
            <label className="block text-[10px] font-semibold text-ink-muted mb-1">From Date</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-full rounded-lg border border-line px-2.5 py-1.5 text-xs" />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-ink-muted mb-1">To Date</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-full rounded-lg border border-line px-2.5 py-1.5 text-xs" />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-ink-muted mb-1">Service</label>
            <select value={service} onChange={(e) => setService(e.target.value)} className="w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs">
              <option value="ALL">All Services</option>
              <option value="seo">SEO</option>
              <option value="meta ads">Meta Ads</option>
              <option value="google ads">Google Ads</option>
              <option value="website">Website</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-ink-muted mb-1">Payment Status</label>
            <select value={invoiceStatus} onChange={(e) => setInvoiceStatus(e.target.value)} className="w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="PAID">Paid</option>
              <option value="PARTIAL">Partial</option>
              <option value="OVERDUE">Overdue</option>
              <option value="SENT">Sent / Open</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-ink-muted mb-1">Department</label>
            <select value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs">
              <option value="ALL">All Departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-ink-muted mb-1">Employee</label>
            <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs">
              <option value="ALL">All Employees</option>
              {data.staffList.map((s) => (
                <option key={s.id} value={s.id}>{s.empCode} — {s.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap rounded-xl bg-white border border-line p-1 no-print">
        {[
          { key: "finance", label: "Accounts & Revenue" },
          { key: "attendance", label: "Attendance Analysis" },
          { key: "leaves", label: "Leave Utilization" },
          { key: "pnl", label: "Quotations & Overhead P&L" },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key as typeof tab)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === t.key ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Finance & Accounts */}
      {tab === "finance" && (
        <div className="space-y-6">
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs font-medium text-rose-800 flex items-center justify-between gap-2 no-print">
              <span>{error}</span>
              <button type="button" onClick={() => load()} className="font-bold underline shrink-0">Retry</button>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card-surface p-5">
              <p className="text-xs font-medium text-ink-muted">Total Billed ({data.finance.invoiceCount})</p>
              <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{formatINR(data.finance.totalBilled)}</p>
            </div>
            <div className="card-surface p-5">
              <p className="text-xs font-medium text-ink-muted">Total Collected</p>
              <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-1.5">{formatINR(data.finance.totalCollected)}</p>
            </div>
            <div className="card-surface p-5">
              <p className="text-xs font-medium text-ink-muted">Pending Due</p>
              <p className="text-2xl font-bold text-rose-700 tabular-nums mt-1.5">{formatINR(data.finance.totalDue)}</p>
            </div>
            <div className="card-surface p-5">
              <p className="text-xs font-medium text-ink-muted">Collection Rate</p>
              <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{data.finance.collectionRate}%</p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="card-surface p-5">
              <h2 className="text-sm font-bold text-navy-900 mb-3">Monthly Billed vs. Collected</h2>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.finance.byMonth}>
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
                    <Bar dataKey="billed" name="Billed" fill="#041E42" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="collected" name="Collected" fill="#FFD100" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card-surface p-5">
              <h2 className="text-sm font-bold text-navy-900 mb-3">Breakdown by Service</h2>
              <div className="divide-y divide-line text-xs tabular-nums">
                {data.finance.byService.map((s) => (
                  <div key={s.service} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-ink">{s.service}</p>
                      <p className="text-[11px] text-ink-muted">{s.count} invoice(s)</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-navy-900">{formatINR(s.billed)}</p>
                      <p className="text-[11px] text-emerald-700">Paid {formatINR(s.collected)} &middot; Due {formatINR(s.due)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {data.finance.paymentsByMethod && data.finance.paymentsByMethod.length > 0 && (
            <div className="card-surface p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-navy-900">Payment Channels Breakdown</h2>
                <span className="text-[11px] font-semibold text-ink-muted tabular-nums">
                  {data.finance.receiptsCount || 0} receipt(s)
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs tabular-nums">
                {data.finance.paymentsByMethod.map((m) => (
                  <div key={m.method} className="rounded-xl bg-canvas border border-line p-3">
                    <p className="text-[10px] font-bold text-ink-muted uppercase tracking-wider">{m.method.replace("_", " ")}</p>
                    <p className="text-base font-bold text-navy-900 mt-1">{formatINR(m.amount)}</p>
                    <p className="text-[11px] text-ink-muted mt-0.5">{m.count} payment(s)</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card-surface overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line">
              <h2 className="text-sm font-bold text-navy-900">Filtered Accounts Ledger ({data.finance.ledger.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                    <th className="py-2.5 px-5">Invoice #</th>
                    <th className="py-2.5 px-3">Client</th>
                    <th className="py-2.5 px-3">Service</th>
                    <th className="py-2.5 px-3">Due Date</th>
                    <th className="py-2.5 px-3 text-right">Billed</th>
                    <th className="py-2.5 px-3 text-right">Paid</th>
                    <th className="py-2.5 px-3 text-right">Due</th>
                    <th className="py-2.5 px-5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line tabular-nums">
                  {data.finance.ledger.map((r) => (
                    <tr key={r.id} className="hover:bg-canvas/40">
                      <td className="py-2.5 px-5 font-mono text-navy-900 whitespace-nowrap">{r.invoiceNumber}</td>
                      <td className="py-2.5 px-3 font-semibold text-ink">{r.clientName}</td>
                      <td className="py-2.5 px-3 text-ink-muted">{r.service}</td>
                      <td className="py-2.5 px-3 text-ink-muted whitespace-nowrap">{formatDateKey(r.dueDate)}</td>
                      <td className="py-2.5 px-3 text-right">{formatINR(r.totalAmount)}</td>
                      <td className="py-2.5 px-3 text-right text-emerald-700">{formatINR(r.paidAmount)}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-rose-700">{r.balanceDue > 0 ? formatINR(r.balanceDue) : "—"}</td>
                      <td className="py-2.5 px-5"><StatusBadge status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Attendance Analysis */}
      {tab === "attendance" && (
        <div className="card-surface overflow-hidden">
          <div className="px-5 py-4 border-b border-line">
            <h2 className="text-sm font-bold text-navy-900">Employee Attendance Summary ({data.attendance.workingDays} working days)</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                  <th className="py-3 px-5">Employee</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3 text-center">Present</th>
                  <th className="py-3 px-3 text-center">Late</th>
                  <th className="py-3 px-3 text-center">Half</th>
                  <th className="py-3 px-3 text-center">Leave</th>
                  <th className="py-3 px-3 text-center">Absent</th>
                  <th className="py-3 px-3 text-right">Hours</th>
                  <th className="py-3 px-5 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line tabular-nums">
                {data.attendance.rows.map((r) => (
                  <tr key={r.id} className="hover:bg-canvas/40">
                    <td className="py-3 px-5">
                      <p className="font-semibold text-ink">{r.name}</p>
                      <p className="text-[11px] font-mono text-ink-muted">{r.empCode}</p>
                    </td>
                    <td className="py-3 px-3 text-ink-muted">{r.department}</td>
                    <td className="py-3 px-3 text-center font-semibold text-emerald-700">{r.present}</td>
                    <td className="py-3 px-3 text-center text-amber-700">{r.late}</td>
                    <td className="py-3 px-3 text-center">{r.halfDay}</td>
                    <td className="py-3 px-3 text-center text-violet-700">{r.onLeave}</td>
                    <td className="py-3 px-3 text-center text-rose-700">{r.absent}</td>
                    <td className="py-3 px-3 text-right">{r.workHours}h</td>
                    <td className="py-3 px-5 text-right font-bold text-navy-900">{r.attendanceRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Leaves Utilization */}
      {tab === "leaves" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card-surface p-5">
              <p className="text-xs text-ink-muted">Leave Requests</p>
              <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{data.leaves.totalRequests}</p>
            </div>
            {data.leaves.byStatus.map((s) => (
              <div key={s.status} className="card-surface p-5">
                <p className="text-xs text-ink-muted">{s.status}</p>
                <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{s.count}</p>
              </div>
            ))}
          </div>

          <div className="card-surface overflow-hidden">
            <div className="px-5 py-4 border-b border-line">
              <h2 className="text-sm font-bold text-navy-900">Employee Leave Quotas Remaining</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                    <th className="py-3 px-5">Employee</th>
                    <th className="py-3 px-3">Department</th>
                    <th className="py-3 px-3 text-center">CL Left</th>
                    <th className="py-3 px-3 text-center">SL Left</th>
                    <th className="py-3 px-3 text-center">EL Left</th>
                    <th className="py-3 px-5 text-center">WFH Left</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.leaves.balances.map((b) => (
                    <tr key={b.id}>
                      <td className="py-3 px-5 font-semibold text-ink">{b.name} <span className="font-mono text-[11px] text-ink-muted ml-1">{b.empCode}</span></td>
                      <td className="py-3 px-3 text-ink-muted">{b.department}</td>
                      <td className="py-3 px-3 text-center">{b.CL.remaining} / {b.CL.allocated}</td>
                      <td className="py-3 px-3 text-center">{b.SL.remaining} / {b.SL.allocated}</td>
                      <td className="py-3 px-3 text-center">{b.EL.remaining} / {b.EL.allocated}</td>
                      <td className="py-3 px-5 text-center">{b.WFH.remaining} / {b.WFH.allocated}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Quotations & Operating Overhead P&L */}
      {tab === "pnl" && (
        <div className="space-y-6">
          {data.finance.overhead.canView ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card-surface p-5">
              <p className="text-xs text-ink-muted">Collected Revenue</p>
              <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-1.5">{formatINR(data.finance.totalCollected)}</p>
            </div>
            <div className="card-surface p-5">
              <p className="text-xs text-ink-muted">Salaries Recorded</p>
              <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{formatINR(data.finance.overhead.salaryExpenseTotal)}</p>
              <p className="text-[11px] text-ink-muted mt-1 tabular-nums">
                Paid {formatINR(data.finance.overhead.salaryPaidTotal)} &middot; Due {formatINR(data.finance.overhead.salaryDueTotal)}
              </p>
            </div>
            <div className="card-surface p-5">
              <p className="text-xs text-ink-muted">Office Rent &amp; Utilities</p>
              <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{formatINR(data.finance.overhead.officeExpenseTotal)}</p>
            </div>
            <div className="card-surface p-5">
              <p className="text-xs text-ink-muted">Net Cash Surplus</p>
              <p className={`text-2xl font-bold tabular-nums mt-1.5 ${data.finance.overhead.netSurplus >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                {formatINR(data.finance.overhead.netSurplus)}
              </p>
            </div>
          </div>
          ) : (
            <div className="card-surface p-5 text-xs text-ink-muted">
              Salary and office expense financials are restricted to Founders and System Administrators.
            </div>
          )}

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="card-surface overflow-hidden">
              <div className="px-5 py-4 border-b border-line">
                <h2 className="text-sm font-bold text-navy-900">Office Expenses Ledger (From SALARYS Sheet)</h2>
              </div>
              {data.finance.overhead.expenses.length === 0 ? (
                <EmptyState icon={<Printer className="h-5 w-5" />} title="No expenses in range" description="Adjust the date filter to view recorded office rent & utility bills." />
              ) : (
                <div className="divide-y divide-line text-xs tabular-nums">
                  {data.finance.overhead.expenses.map((e) => (
                    <div key={e.id} className="px-5 py-3 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-ink">{e.title}</p>
                        <p className="text-[11px] text-ink-muted">{e.monthKey} &middot; {e.category}</p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-bold text-navy-900">{formatINR(e.amount)}</span>
                        <StatusBadge status={e.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card-surface p-5 space-y-3">
              <h2 className="text-sm font-bold text-navy-900">Quotations Performance</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-canvas border border-line p-3.5">
                  <p className="text-ink-muted">Total Quoted</p>
                  <p className="text-lg font-bold text-navy-900 tabular-nums mt-1">{formatINR(data.quotations.totalQuotedValue)}</p>
                  <p className="text-[11px] text-ink-muted">{data.quotations.totalCount} quotation(s)</p>
                </div>
                <div className="rounded-xl bg-canvas border border-line p-3.5">
                  <p className="text-ink-muted">Won / Converted</p>
                  <p className="text-lg font-bold text-emerald-700 tabular-nums mt-1">{formatINR(data.quotations.wonValue)}</p>
                  <p className="text-[11px] text-ink-muted">{data.quotations.conversionRate}% conversion</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
