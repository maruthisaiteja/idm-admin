"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  IndianRupee,
  LogIn,
  LogOut,
  MessageCircle,
  TrendingUp,
  Users,
  AlertTriangle,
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
import { Avatar, PageSkeleton, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { formatDateKey, formatDuration, formatINR, formatTimeIST } from "@/lib/time";
import { LEAVE_TYPE_LABELS, type LeaveType } from "@/lib/types";

interface SummaryData {
  today: string;
  month: string;
  isTodayWeekOff: boolean;
  todayHoliday: string | null;
  officeStartTime: string;
  officeEndTime: string;
  gracePeriodMins: number;
  todayAttendance: {
    id: string;
    status: string;
    checkInTime: string | null;
    checkOutTime: string | null;
    workMinutes: number;
    workMode: string;
    isLate: boolean;
    lateByMinutes: number;
  } | null;
  myStats: {
    workingDaysElapsed: number;
    present: number;
    late: number;
    leaveDays: number;
    attendanceRate: number;
  };
  myLeaveBalances: Array<{ leaveType: LeaveType; allocated: number; used: number }>;
  myRecentLeaves: Array<{
    id: string;
    leaveType: LeaveType;
    fromDate: string;
    toDate: string;
    totalDays: number;
    status: string;
  }>;
  upcomingHolidays: Array<{ id: string; dateKey: string; name: string; type: string }>;
  teamStats: {
    total: number;
    present: number;
    late: number;
    onLeave: number;
    unmarked: number;
    roster: Array<{
      id: string;
      name: string;
      empCode: string;
      designation: string;
      avatarUrl: string | null;
      status: string;
      checkInTime: string | null;
      workMode: string | null;
    }>;
  } | null;
  pendingLeaves: Array<{
    id: string;
    leaveType: LeaveType;
    fromDate: string;
    toDate: string;
    totalDays: number;
    reason: string;
    user: { id: string; name: string; designation: string; avatarUrl: string | null };
  }> | null;
  finance: {
    totalCollected: number;
    pendingReceivables: number;
    overdueAmount: number;
    overdueCount: number;
    activeClients: number;
    monthlyRetainerBook: number;
    monthlyTrend: Array<{ month: string; billed: number; collected: number }>;
    urgentInvoices: Array<{
      id: string;
      invoiceNumber: string;
      dueDate: string;
      balanceDue: number;
      status: string;
      client: { id: string; name: string; phone: string; whatsappNumber: string | null };
    }>;
  } | null;
  recentWhatsApp: Array<{
    id: string;
    recipientName: string;
    status: string;
    provider: string;
    sentAt: string;
    invoice: { invoiceNumber: string } | null;
  }> | null;
}

export default function DashboardPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [punchBusy, setPunchBusy] = useState(false);
  const [workMode, setWorkMode] = useState<"OFFICE" | "WFH" | "CLIENT_SITE">("OFFICE");
  const [liveMins, setLiveMins] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard/summary", { cache: "no-store" });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Live elapsed timer when checked in and not checked out
  useEffect(() => {
    const checkIn = data?.todayAttendance?.checkInTime;
    const checkOut = data?.todayAttendance?.checkOutTime;
    if (!checkIn || checkOut) {
      setLiveMins(data?.todayAttendance?.workMinutes || 0);
      return;
    }
    const tick = () => {
      setLiveMins(Math.max(1, Math.round((Date.now() - new Date(checkIn).getTime()) / 60000)));
    };
    tick();
    const timer = setInterval(tick, 30000);
    return () => clearInterval(timer);
  }, [data?.todayAttendance]);

  const handleCheckIn = async () => {
    setPunchBusy(true);
    try {
      const res = await fetch("/api/attendance/today", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workMode }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error("Check-in blocked", json.error);
        return;
      }
      toast.success(json.message || "Checked in for today");
      load();
    } finally {
      setPunchBusy(false);
    }
  };

  const handleCheckOut = async () => {
    setPunchBusy(true);
    try {
      const res = await fetch("/api/attendance/today", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error("Check-out failed", json.error);
        return;
      }
      toast.success("Checked out for today", `Total logged: ${formatDuration(json.attendance.workMinutes)}`);
      load();
    } finally {
      setPunchBusy(false);
    }
  };

  const handleQuickLeave = async (id: string, action: "APPROVE" | "REJECT") => {
    const remarks =
      action === "APPROVE" ? "Approved via dashboard quick review." : "Declined — please coordinate with manager.";
    const res = await fetch(`/api/leaves/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reviewRemarks: remarks }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error("Action failed", json.error);
      return;
    }
    toast.success(action === "APPROVE" ? "Leave approved" : "Leave rejected");
    load();
  };

  const handleQuickWhatsApp = async (invoiceId: string, invoiceNumber: string) => {
    const res = await fetch("/api/whatsapp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceIds: [invoiceId] }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error("Reminder failed", json.error);
      return;
    }
    toast.success("WhatsApp reminder queued", `Logged for ${invoiceNumber}`);
    load();
  };

  if (loading || !data) return <PageSkeleton />;

  const isExecutive = user?.role === "FOUNDER" || user?.role === "ADMIN";
  const att = data.todayAttendance;
  const isClosedToday = data.isTodayWeekOff || Boolean(data.todayHoliday);
  const firstName = user?.name?.split(" ")[0] || "there";

  return (
    <div className="space-y-6">
      {/* Greeting Header + Inline Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-navy-900">
            Good morning, {firstName}
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            {formatDateKey(data.today, { weekday: true })} &middot; Shift {data.officeStartTime} – {data.officeEndTime} IST ({data.gracePeriodMins}m grace)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isExecutive && can("leaves.apply") && (
            <Link
              href="/dashboard/leaves"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white hover:bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition-colors"
            >
              <CalendarClock className="h-4 w-4 text-navy-700" />
              Apply Leave
            </Link>
          )}
          {can("holidays.manage") && (
            <Link
              href="/dashboard/salaries"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white hover:bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition-colors"
            >
              <IndianRupee className="h-4 w-4 text-navy-700" />
              Salaries
            </Link>
          )}
          {can("holidays.manage") && (
            <Link
              href="/dashboard/attendance"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white hover:bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition-colors"
            >
              <Calendar className="h-4 w-4 text-gold-ink" />
              Custom Holidays
            </Link>
          )}
          {can("quotations.manage") && (
            <Link
              href="/dashboard/quotations"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white hover:bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition-colors"
            >
              <FileText className="h-4 w-4 text-navy-700" />
              New Quotation
            </Link>
          )}
          {can("invoices.manage") && (
            <Link
              href="/dashboard/invoices"
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-3.5 py-2 text-xs font-semibold text-white transition-transform active:scale-[0.96]"
            >
              <FileText className="h-4 w-4 text-gold-500" />
              New Invoice
            </Link>
          )}
        </div>
      </div>

      {/* Hero Banner: Staff Check-In for Employees/Managers | Executive Oversight Strip for Founders/Admin */}
      {isExecutive ? (
        <section className="rounded-2xl bg-navy-900 text-white p-5 sm:p-6 shadow-sm relative overflow-hidden">
          <div
            aria-hidden="true"
            className="absolute -right-24 -top-24 h-64 w-64 rounded-full bg-gold-500/10 pointer-events-none"
          />
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gold-500">
                  <Users className="h-4 w-4" />
                  Executive Staff Overview
                </span>
                {isClosedToday && (
                  <span className="rounded-full bg-gold-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-gold-500">
                    {data.todayHoliday ? `Holiday: ${data.todayHoliday}` : "Weekly Off"}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 pt-1">
                <p className="text-2xl sm:text-3xl font-bold tabular-nums tracking-tight">
                  {data.teamStats?.present ?? 0} / {data.teamStats?.total ?? 0}
                  <span className="text-xs font-medium text-white/65 ml-2">staff checked in today</span>
                </p>
                <p className="text-xs text-white/75 tabular-nums">
                  Unmarked: <strong className="text-white">{data.teamStats?.unmarked ?? 0}</strong> &middot; On Leave:{" "}
                  <strong className="text-white">{data.teamStats?.onLeave ?? 0}</strong> &middot; Pending Leaves:{" "}
                  <strong className="text-gold-500">{data.pendingLeaves?.length ?? 0}</strong>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                href="/dashboard/leaves"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gold-500 hover:bg-gold-600 text-navy-950 font-bold text-xs px-4 py-2.5 transition-transform active:scale-[0.96]"
              >
                <CalendarClock className="h-4 w-4" />
                Review Leaves ({data.pendingLeaves?.length ?? 0})
              </Link>
              <Link
                href="/dashboard/reports"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors"
              >
                Reports
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>
      ) : (
      <section className="rounded-2xl bg-navy-900 text-white p-5 sm:p-6 shadow-sm relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute -right-24 -top-24 h-64 w-64 rounded-full bg-gold-500/10 pointer-events-none"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gold-500">
                <CalendarCheck2 className="h-4 w-4" />
                Today&apos;s Attendance
              </span>
              {att ? (
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  {att.status === "LATE" ? `Late (${att.lateByMinutes}m)` : att.status.replace("_", " ")}
                </span>
              ) : isClosedToday ? (
                <span className="rounded-full bg-gold-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-gold-500">
                  {data.todayHoliday ? `Holiday: ${data.todayHoliday}` : "Weekly Off"}
                </span>
              ) : (
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/80">
                  Not Checked In
                </span>
              )}
            </div>

            {att?.checkInTime ? (
              <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 pt-1">
                <p className="text-2xl sm:text-3xl font-bold tabular-nums tracking-tight">
                  {formatDuration(liveMins)}
                  <span className="text-xs font-medium text-white/65 ml-2">
                    {att.checkOutTime ? "logged today" : "elapsed"}
                  </span>
                </p>
                <p className="text-xs text-white/75 tabular-nums">
                  In: <strong className="text-white">{formatTimeIST(att.checkInTime)}</strong>
                  {att.checkOutTime && (
                    <>
                      {" "}&middot; Out: <strong className="text-white">{formatTimeIST(att.checkOutTime)}</strong>
                    </>
                  )}
                  {" "}&middot; Mode: <strong className="text-gold-500">{att.workMode}</strong>
                </p>
              </div>
            ) : (
              <p className="text-sm text-white/75 max-w-xl">
                {isClosedToday
                  ? "Enjoy your scheduled day off. Same-day attendance marking reopens on the next working day."
                  : "Attendance can strictly be marked for today's IST date from your signed-in account."}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!att?.checkInTime && !isClosedToday && (
              <>
                <select
                  value={workMode}
                  onChange={(e) => setWorkMode(e.target.value as "OFFICE" | "WFH" | "CLIENT_SITE")}
                  aria-label="Work mode"
                  className="rounded-xl bg-white/10 border border-white/20 px-3 py-2.5 text-xs font-semibold text-white focus:outline-none focus:border-gold-500"
                >
                  <option value="OFFICE" className="text-ink">Office (Shamshabad)</option>
                  <option value="WFH" className="text-ink">Work From Home</option>
                  <option value="CLIENT_SITE" className="text-ink">Client Site Visit</option>
                </select>
                <button
                  type="button"
                  disabled={punchBusy}
                  onClick={handleCheckIn}
                  className="inline-flex items-center gap-2 rounded-xl bg-gold-500 hover:bg-gold-600 text-navy-950 font-bold text-xs px-5 py-2.5 transition-transform active:scale-[0.96] disabled:opacity-60"
                >
                  <LogIn className="h-4 w-4" />
                  {punchBusy ? "Marking..." : "Mark Present Now"}
                </button>
              </>
            )}

            {att?.checkInTime && !att?.checkOutTime && (
              <button
                type="button"
                disabled={punchBusy}
                onClick={handleCheckOut}
                className="inline-flex items-center gap-2 rounded-xl bg-white text-navy-900 hover:bg-slate-100 font-bold text-xs px-5 py-2.5 transition-transform active:scale-[0.96] disabled:opacity-60"
              >
                <LogOut className="h-4 w-4" />
                {punchBusy ? "Saving..." : "Check Out"}
              </button>
            )}

            {att?.checkOutTime && (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/30 px-4 py-2 text-xs font-semibold text-emerald-200">
                <CheckCircle2 className="h-4 w-4" />
                Day Complete
              </span>
            )}

            <Link
              href="/dashboard/attendance"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors"
            >
              Calendar
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>
      )}

      {/* Executive Finance KPIs (Founders / Managers / Admin) */}
      {data.finance && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card-surface p-5">
            <div className="flex items-center justify-between text-ink-muted text-xs font-medium">
              <span>Total Collected</span>
              <IndianRupee className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-bold text-navy-900 tabular-nums mt-2">
              {formatINR(data.finance.totalCollected)}
            </p>
            <p className="text-xs text-ink-muted mt-1">Across recorded client payments</p>
          </div>

          <div className="card-surface p-5">
            <div className="flex items-center justify-between text-ink-muted text-xs font-medium">
              <span>Pending Receivables</span>
              <TrendingUp className="h-4 w-4 text-navy-700" />
            </div>
            <p className="text-2xl font-bold text-navy-900 tabular-nums mt-2">
              {formatINR(data.finance.pendingReceivables)}
            </p>
            <p className="text-xs text-ink-muted mt-1">Open GST invoices awaiting settlement</p>
          </div>

          <div className="card-surface p-5">
            <div className="flex items-center justify-between text-ink-muted text-xs font-medium">
              <span>Overdue Balance</span>
              <AlertTriangle className="h-4 w-4 text-rose-600" />
            </div>
            <p className="text-2xl font-bold text-rose-700 tabular-nums mt-2">
              {formatINR(data.finance.overdueAmount)}
            </p>
            <p className="text-xs text-rose-700/80 mt-1">
              {data.finance.overdueCount} overdue invoice(s) need follow-up
            </p>
          </div>

          <div className="card-surface p-5">
            <div className="flex items-center justify-between text-ink-muted text-xs font-medium">
              <span>Active Retainer Book</span>
              <Users className="h-4 w-4 text-gold-ink" />
            </div>
            <p className="text-2xl font-bold text-navy-900 tabular-nums mt-2">
              {formatINR(data.finance.monthlyRetainerBook)}
            </p>
            <p className="text-xs text-ink-muted mt-1">{data.finance.activeClients} active client accounts</p>
          </div>
        </section>
      )}

      {/* Personal Attendance KPIs for Employees (when no finance panel) */}
      {!data.finance && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card-surface p-5">
            <p className="text-xs font-medium text-ink-muted">Monthly Attendance</p>
            <p className="text-2xl font-bold text-navy-900 tabular-nums mt-2">{data.myStats.attendanceRate}%</p>
            <p className="text-xs text-ink-muted mt-1">{data.myStats.present} of {data.myStats.workingDaysElapsed} working days</p>
          </div>
          <div className="card-surface p-5">
            <p className="text-xs font-medium text-ink-muted">Late Arrivals</p>
            <p className="text-2xl font-bold text-amber-700 tabular-nums mt-2">{data.myStats.late}</p>
            <p className="text-xs text-ink-muted mt-1">This month</p>
          </div>
          <div className="card-surface p-5">
            <p className="text-xs font-medium text-ink-muted">Leaves Taken</p>
            <p className="text-2xl font-bold text-navy-900 tabular-nums mt-2">{data.myStats.leaveDays}</p>
            <p className="text-xs text-ink-muted mt-1">Approved days this month</p>
          </div>
          <div className="card-surface p-5">
            <p className="text-xs font-medium text-ink-muted">Casual Leave Left</p>
            <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-2">
              {(() => {
                const cl = data.myLeaveBalances.find((b) => b.leaveType === "CL");
                return cl ? Math.max(0, cl.allocated - cl.used) : 0;
              })()}
            </p>
            <p className="text-xs text-ink-muted mt-1">Remaining annual quota</p>
          </div>
        </section>
      )}

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Primary Column */}
        <div className="lg:col-span-8 space-y-6">
          {data.finance && (
            <div className="card-surface p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-bold text-navy-900">Billed vs. Collected (Active Months)</h2>
                  <p className="text-xs text-ink-muted mt-0.5">Actual invoices billed compared to recorded receipts</p>
                </div>
                <Link href="/dashboard/invoices" className="text-xs font-semibold text-navy-700 hover:underline">
                  View ledger
                </Link>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.finance.monthlyTrend} barGap={6}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eceae3" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#525c6c" }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#525c6c" }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(4, 30, 66, 0.04)" }}
                      content={({ active, payload, label }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        return (
                          <div className="rounded-xl bg-white border border-line px-3.5 py-2.5 shadow-lg text-xs">
                            <p className="font-bold text-navy-900 mb-1.5">{label}</p>
                            {payload.map((entry) => (
                              <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4 tabular-nums">
                                <span className="flex items-center gap-1.5 text-ink-muted">
                                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
                                  {entry.name}
                                </span>
                                <span className="font-semibold text-ink">{formatINR(Number(entry.value || 0))}</span>
                              </div>
                            ))}
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="billed" name="Billed" fill="#041E42" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="collected" name="Collected" fill="#FFD100" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Urgent Unpaid Invoices with 1-click WhatsApp Remind */}
          {data.finance && data.finance.urgentInvoices.length > 0 && (
            <div className="card-surface overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-line">
                <div>
                  <h2 className="text-base font-bold text-navy-900">Payment Follow-Up Queue</h2>
                  <p className="text-xs text-ink-muted">Overdue &amp; upcoming client invoices</p>
                </div>
                <Link href="/dashboard/whatsapp" className="text-xs font-semibold text-navy-700 hover:underline">
                  Automation rules
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                      <th className="py-2.5 px-5">Invoice</th>
                      <th className="py-2.5 px-3">Client</th>
                      <th className="py-2.5 px-3">Due Date</th>
                      <th className="py-2.5 px-3 text-right">Balance</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {data.finance.urgentInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-canvas/50 transition-colors">
                        <td className="py-3 px-5 font-mono text-xs font-medium text-navy-900 whitespace-nowrap">
                          {inv.invoiceNumber}
                        </td>
                        <td className="py-3 px-3 text-xs font-semibold text-ink">{inv.client.name}</td>
                        <td className="py-3 px-3 text-xs text-ink-muted tabular-nums whitespace-nowrap">
                          {formatDateKey(inv.dueDate)}
                        </td>
                        <td className="py-3 px-3 text-xs font-bold text-ink text-right tabular-nums whitespace-nowrap">
                          {formatINR(inv.balanceDue)}
                        </td>
                        <td className="py-3 px-3">
                          <StatusBadge status={inv.status} />
                        </td>
                        <td className="py-3 px-5 text-right">
                          {can("whatsapp.send") && (
                            <button
                              type="button"
                              onClick={() => handleQuickWhatsApp(inv.id, inv.invoiceNumber)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition-colors whitespace-nowrap"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              Remind
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Employee Leave Balances */}
          {!data.finance && (
            <div className="card-surface p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-navy-900">Your Leave Balances</h2>
                <Link href="/dashboard/leaves" className="text-xs font-semibold text-navy-700 hover:underline">
                  Apply leave
                </Link>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                {data.myLeaveBalances.map((b) => {
                  const rem = Math.max(0, b.allocated - b.used);
                  const pct = b.allocated > 0 ? Math.min(100, Math.round((rem / b.allocated) * 100)) : 0;
                  return (
                    <div key={b.leaveType} className="rounded-xl bg-canvas border border-line p-4">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-ink">{LEAVE_TYPE_LABELS[b.leaveType]}</p>
                        <span className="text-xs font-mono font-semibold text-navy-900 tabular-nums">
                          {rem} / {b.allocated}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 mt-3 overflow-hidden">
                        <div className="h-full rounded-full bg-navy-900" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="text-[11px] text-ink-muted mt-2">{b.used} used this year</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pending Leave Approvals Queue (Approvers) */}
          {data.pendingLeaves && data.pendingLeaves.length > 0 && (
            <div className="card-surface overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-line">
                <div>
                  <h2 className="text-base font-bold text-navy-900">Pending Leave Approvals</h2>
                  <p className="text-xs text-ink-muted">{data.pendingLeaves.length} request(s) awaiting decision</p>
                </div>
                <Link href="/dashboard/leaves" className="text-xs font-semibold text-navy-700 hover:underline">
                  Review all
                </Link>
              </div>
              <div className="divide-y divide-line">
                {data.pendingLeaves.map((req) => (
                  <div key={req.id} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <Avatar name={req.user.name} src={req.user.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink">
                          {req.user.name}{" "}
                          <span className="text-xs font-medium text-ink-muted">
                            &middot; {req.leaveType} ({req.totalDays}d)
                          </span>
                        </p>
                        <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
                          {formatDateKey(req.fromDate)} to {formatDateKey(req.toDate)}
                        </p>
                        <p className="text-xs text-ink-muted/90 mt-1 line-clamp-1">{req.reason}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleQuickLeave(req.id, "REJECT")}
                        className="rounded-lg border border-line bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickLeave(req.id, "APPROVE")}
                        className="rounded-lg bg-navy-900 hover:bg-navy-800 px-3 py-1.5 text-xs font-semibold text-white transition-transform active:scale-[0.96]"
                      >
                        Approve
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Side Column */}
        <div className="lg:col-span-4 space-y-6">
          {/* Team Attendance Pulse */}
          {data.teamStats && (
            <div className="card-surface overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-line">
                <div>
                  <h2 className="text-sm font-bold text-navy-900">Team Pulse Today</h2>
                  <p className="text-xs text-ink-muted tabular-nums">
                    {data.teamStats.present} present &middot; {data.teamStats.unmarked} unmarked
                  </p>
                </div>
                <Link href="/dashboard/attendance" className="text-xs font-semibold text-navy-700 hover:underline">
                  Register
                </Link>
              </div>
              <div className="divide-y divide-line max-h-80 overflow-y-auto">
                {data.teamStats.roster.map((member) => (
                  <div key={member.id} className="px-4 py-2.5 flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <Avatar name={member.name} src={member.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink truncate">{member.name}</p>
                        <p className="text-[11px] text-ink-muted truncate tabular-nums">
                          {member.checkInTime ? `In ${formatTimeIST(member.checkInTime)}` : member.designation}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={member.status} className="shrink-0" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Upcoming Official Holidays */}
          <div className="card-surface p-5">
            <div className="flex items-center gap-2 mb-3">
              <Calendar className="h-4 w-4 text-gold-ink" />
              <h2 className="text-sm font-bold text-navy-900">Upcoming Holidays</h2>
            </div>
            {data.upcomingHolidays.length === 0 ? (
              <p className="text-xs text-ink-muted py-3">No upcoming holidays scheduled.</p>
            ) : (
              <div className="space-y-2.5">
                {data.upcomingHolidays.map((h) => (
                  <div key={h.id} className="flex items-center justify-between gap-3 rounded-xl bg-canvas border border-line px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink truncate">{h.name}</p>
                      <p className="text-[11px] text-ink-muted tabular-nums">{formatDateKey(h.dateKey, { weekday: true })}</p>
                    </div>
                    <StatusBadge status="HOLIDAY" label={h.type === "REGIONAL" ? "State" : "Public"} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Employee Recent Leaves */}
          {!data.teamStats && data.myRecentLeaves.length > 0 && (
            <div className="card-surface p-5">
              <div className="flex items-center gap-2 mb-3">
                <Clock className="h-4 w-4 text-navy-700" />
                <h2 className="text-sm font-bold text-navy-900">Recent Leave Requests</h2>
              </div>
              <div className="space-y-2.5">
                {data.myRecentLeaves.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 rounded-xl bg-canvas border border-line px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink">{l.leaveType} &middot; {l.totalDays} day(s)</p>
                      <p className="text-[11px] text-ink-muted tabular-nums">{formatDateKey(l.fromDate)}</p>
                    </div>
                    <StatusBadge status={l.status} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent WhatsApp Activity */}
          {data.recentWhatsApp && data.recentWhatsApp.length > 0 && (
            <div className="card-surface p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-navy-900">WhatsApp Activity</h2>
                <Link href="/dashboard/whatsapp" className="text-xs font-semibold text-navy-700 hover:underline">
                  Logs
                </Link>
              </div>
              <div className="space-y-2.5">
                {data.recentWhatsApp.map((log) => (
                  <div key={log.id} className="flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">{log.recipientName}</p>
                      <p className="text-[11px] text-ink-muted font-mono truncate">
                        {log.invoice?.invoiceNumber || "Direct message"}
                      </p>
                    </div>
                    <StatusBadge status={log.status} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
