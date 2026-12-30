"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, CheckCircle2, Info, Plus, Send, Users, XCircle } from "lucide-react";
import { Avatar, EmptyState, Modal, PageSkeleton, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { computeLeaveWorkingDays, formatDateKey, getTodayISTKey, isValidDateKey } from "@/lib/time";
import { LEAVE_TYPE_LABELS, type LeaveType } from "@/lib/types";

interface LeaveBalanceRow {
  leaveType: LeaveType;
  allocated: number;
  used: number;
}

interface LeaveReqRow {
  id: string;
  leaveType: LeaveType;
  fromDate: string;
  toDate: string;
  dayType: string;
  totalDays: number;
  reasonCategory: string;
  reason: string;
  emergencyContact: string | null;
  status: string;
  reviewRemarks: string | null;
  createdAt: string;
  handoverTo?: { id: string; name: string } | null;
  reviewedBy?: { id: string; name: string } | null;
  user?: { id: string; name: string; empCode: string; designation: string; department: string; avatarUrl: string | null };
  applicantRemaining?: number | null;
  teamConflicts?: number;
}

interface StaffBalanceRow {
  id: string;
  empCode: string;
  name: string;
  designation: string;
  department: string;
  avatarUrl: string | null;
  CL: { allocated: number; used: number; remaining: number };
  SL: { allocated: number; used: number; remaining: number };
  EL: { allocated: number; used: number; remaining: number };
  WFH: { allocated: number; used: number; remaining: number };
}

interface LeavesResponse {
  year: number;
  canApply: boolean;
  canApprove: boolean;
  balances: LeaveBalanceRow[];
  myRequests: LeaveReqRow[];
  teammates: Array<{ id: string; name: string; empCode: string; designation: string }>;
  teamRequests: LeaveReqRow[] | null;
  employeeBalances: StaffBalanceRow[] | null;
  pendingCount: number;
  policy: { weeklyOffDays: number[]; alternateSaturdayOff: boolean };
  holidays: Array<{ dateKey: string; name: string; type: string }>;
}

export default function LeavesPage() {
  const toast = useToast();
  const [data, setData] = useState<LeavesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"apply" | "history" | "approvals" | "balances">("approvals");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [submitting, setSubmitting] = useState(false);
  const [initializedTab, setInitializedTab] = useState(false);

  const [form, setForm] = useState({
    leaveType: "CL" as LeaveType,
    fromDate: getTodayISTKey(),
    toDate: getTodayISTKey(),
    dayType: "FULL_DAY" as "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF",
    reasonCategory: "PERSONAL" as "PERSONAL" | "MEDICAL" | "FAMILY" | "EMERGENCY" | "WORK_REMOTE" | "OTHER",
    reason: "",
    handoverToId: "",
    emergencyContact: "",
  });

  const [reviewTarget, setReviewTarget] = useState<LeaveReqRow | null>(null);
  const [reviewAction, setReviewAction] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [reviewRemarks, setReviewRemarks] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/leaves", { cache: "no-store" });
      if (res.ok) {
        const json: LeavesResponse = await res.json();
        setData(json);
        if (!initializedTab) {
          setTab(json.canApply ? "apply" : "approvals");
          setInitializedTab(true);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [initializedTab]);

  useEffect(() => {
    load();
  }, [load]);

  const holidayMap = useMemo(
    () => new Map((data?.holidays || []).map((h) => [h.dateKey, h.name])),
    [data?.holidays]
  );

  const liveCalc = useMemo(() => {
    if (!data || !isValidDateKey(form.fromDate) || !isValidDateKey(form.toDate) || form.toDate < form.fromDate) {
      return null;
    }
    return computeLeaveWorkingDays({
      fromDate: form.fromDate,
      toDate: form.toDate,
      dayType: form.dayType,
      weeklyOffDays: data.policy.weeklyOffDays,
      alternateSaturdayOff: data.policy.alternateSaturdayOff,
      holidayMap,
    });
  }, [data, form.fromDate, form.toDate, form.dayType, holidayMap]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          handoverToId: form.handoverToId || null,
          emergencyContact: form.emergencyContact || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) return toast.error("Could not submit leave", json.error);
      toast.success("Leave request submitted", `${json.leave.totalDays} net working day(s) requested.`);
      setForm((p) => ({ ...p, reason: "", handoverToId: "", emergencyContact: "" }));
      setTab("history");
      load();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: string) => {
    const res = await fetch(`/api/leaves/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CANCEL" }),
    });
    if (!res.ok) {
      const j = await res.json();
      return toast.error("Cancel failed", j.error);
    }
    toast.success("Leave request cancelled");
    load();
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setReviewBusy(true);
    try {
      const res = await fetch(`/api/leaves/${reviewTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: reviewAction, reviewRemarks }),
      });
      const json = await res.json();
      if (!res.ok) return toast.error("Action failed", json.error);
      toast.success(
        reviewAction === "APPROVE" ? "Leave approved & synced to attendance" : "Leave request rejected"
      );
      setReviewTarget(null);
      setReviewRemarks("");
      load();
    } finally {
      setReviewBusy(false);
    }
  };

  if (loading || !data) return <PageSkeleton />;

  const coreBalances = data.balances.filter((b) => ["CL", "SL", "EL", "WFH"].includes(b.leaveType));
  const filteredTeamRequests = (data.teamRequests || []).filter(
    (r) => statusFilter === "ALL" || r.status === statusFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">
            {data.canApply ? "Leave Requests" : "Employee Leave Approvals"}
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            {data.canApply
              ? `Formal leave applications automatically exclude Sundays and official ${data.year} holidays.`
              : `Monitor staff leave balances and review employee requests (Founders & Admins do not apply for leave).`}
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl bg-white border border-line p-1 self-start">
          {data.canApply && (
            <>
              <button
                type="button"
                onClick={() => setTab("apply")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                  tab === "apply" ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                Apply Leave
              </button>
              <button
                type="button"
                onClick={() => setTab("history")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  tab === "history" ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
                }`}
              >
                My Requests ({data.myRequests.length})
              </button>
            </>
          )}
          {data.canApprove && (
            <>
              <button
                type="button"
                onClick={() => setTab("approvals")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                  tab === "approvals" ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
                }`}
              >
                {data.canApply ? "Team Approvals" : "Leave Requests"}
                {data.pendingCount > 0 && (
                  <span className="rounded-full bg-gold-500 text-navy-950 px-1.5 py-0.2 text-[10px] font-bold tabular-nums">
                    {data.pendingCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setTab("balances")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                  tab === "balances" ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Staff Balances
              </button>
            </>
          )}
        </div>
      </div>

      {/* Personal Balance Cards (Employees / Managers only) */}
      {data.canApply && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {coreBalances.map((b) => {
            const remaining = Math.max(0, b.allocated - b.used);
            const pct = b.allocated > 0 ? Math.min(100, Math.round((remaining / b.allocated) * 100)) : 0;
            return (
              <div key={b.leaveType} className="card-surface p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-ink">{LEAVE_TYPE_LABELS[b.leaveType]}</p>
                  <span className="font-mono text-[11px] font-semibold bg-canvas border border-line rounded px-1.5 py-0.5 text-navy-900">
                    {b.leaveType}
                  </span>
                </div>
                <p className="text-2xl font-bold text-navy-900 tabular-nums mt-2">
                  {remaining}
                  <span className="text-xs font-normal text-ink-muted ml-1.5">/ {b.allocated} days left</span>
                </p>
                <div className="h-2 rounded-full bg-canvas mt-3 overflow-hidden border border-line">
                  <div className="h-full rounded-full bg-navy-900" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-[11px] text-ink-muted mt-2">{b.used} used in {data.year}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB: Apply Leave (Staff only) */}
      {tab === "apply" && data.canApply && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={handleSubmit} className="lg:col-span-8 card-surface p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-navy-900">Formal Leave Application Form</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Submitted requests are routed directly to Founders and Operations Management for approval.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Leave Type</label>
                <select
                  value={form.leaveType}
                  onChange={(e) => setForm((p) => ({ ...p, leaveType: e.target.value as LeaveType }))}
                  className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm text-ink focus:border-navy-900 focus:outline-none"
                >
                  <option value="CL">Casual Leave (CL)</option>
                  <option value="SL">Sick Leave (SL)</option>
                  <option value="EL">Earned / Privilege Leave (EL)</option>
                  <option value="WFH">Work From Home (WFH)</option>
                  <option value="COMP_OFF">Compensatory Off</option>
                  <option value="LOP">Loss of Pay (LOP)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Reason Category</label>
                <select
                  value={form.reasonCategory}
                  onChange={(e) => setForm((p) => ({ ...p, reasonCategory: e.target.value as typeof form.reasonCategory }))}
                  className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm text-ink focus:border-navy-900 focus:outline-none"
                >
                  <option value="PERSONAL">Personal Commitment</option>
                  <option value="MEDICAL">Medical / Health</option>
                  <option value="FAMILY">Family Function / Matter</option>
                  <option value="EMERGENCY">Urgent Emergency</option>
                  <option value="WORK_REMOTE">Remote Work Request</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">From Date</label>
                <input
                  type="date"
                  required
                  value={form.fromDate}
                  onChange={(e) => {
                    const nextFrom = e.target.value;
                    setForm((p) => ({
                      ...p,
                      fromDate: nextFrom,
                      toDate: p.toDate < nextFrom || p.dayType !== "FULL_DAY" ? nextFrom : p.toDate,
                    }));
                  }}
                  className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">To Date</label>
                <input
                  type="date"
                  required
                  min={form.fromDate}
                  disabled={form.dayType !== "FULL_DAY"}
                  value={form.toDate}
                  onChange={(e) => setForm((p) => ({ ...p, toDate: e.target.value }))}
                  className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm text-ink disabled:bg-canvas"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Day Type</label>
                <select
                  value={form.dayType}
                  onChange={(e) => {
                    const next = e.target.value as typeof form.dayType;
                    setForm((p) => ({
                      ...p,
                      dayType: next,
                      toDate: next !== "FULL_DAY" ? p.fromDate : p.toDate,
                    }));
                  }}
                  className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm text-ink"
                >
                  <option value="FULL_DAY">Full Day</option>
                  <option value="FIRST_HALF">First Half (Morning)</option>
                  <option value="SECOND_HALF">Second Half (Afternoon)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1.5">
                Detailed Reason &amp; Work Continuity Plan
              </label>
              <textarea
                required
                minLength={12}
                rows={4}
                value={form.reason}
                onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder="State the reason clearly and note any pending client tasks or deliverables..."
                className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Backup / Handover Colleague</label>
                <select
                  value={form.handoverToId}
                  onChange={(e) => setForm((p) => ({ ...p, handoverToId: e.target.value }))}
                  className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm text-ink"
                >
                  <option value="">Select colleague (optional)</option>
                  {data.teammates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.empCode})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Emergency Contact Number</label>
                <input
                  type="text"
                  value={form.emergencyContact}
                  onChange={(e) => setForm((p) => ({ ...p, emergencyContact: e.target.value }))}
                  placeholder="+91 98480 XXXXX"
                  className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={submitting || !liveCalc || liveCalc.totalDays <= 0}
                className="inline-flex items-center gap-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-semibold text-sm px-6 py-2.5 transition-transform active:scale-[0.96] disabled:opacity-50"
              >
                <Send className="h-4 w-4 text-gold-500" />
                {submitting ? "Submitting..." : "Submit Leave Application"}
              </button>
            </div>
          </form>

          <div className="lg:col-span-4 space-y-4">
            <div className="card-surface p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-navy-700" />
                <h3 className="text-sm font-bold text-navy-900">Net Leave Calculation</h3>
              </div>

              {liveCalc ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-navy-900 text-white p-4">
                    <p className="text-xs text-white/70">Net Working Days Deducted</p>
                    <p className="text-3xl font-bold text-gold-500 tabular-nums mt-1">
                      {liveCalc.totalDays} {liveCalc.totalDays === 1 ? "day" : "days"}
                    </p>
                  </div>
                  <div className="text-xs space-y-2">
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Sundays / Weekly Offs Excluded</span>
                      <span className="font-semibold text-ink tabular-nums">{liveCalc.excludedWeekOffs.length}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Official &amp; Custom Holidays Excluded</span>
                      <span className="font-semibold text-ink tabular-nums">{liveCalc.excludedHolidays.length}</span>
                    </div>
                  </div>
                  {liveCalc.excludedHolidays.length > 0 && (
                    <div className="rounded-xl bg-gold-soft border border-amber-200 p-3 text-xs text-gold-ink space-y-1">
                      <p className="font-semibold">Included holidays (not deducted):</p>
                      {liveCalc.excludedHolidays.map((h) => (
                        <p key={h.dateKey}>&bull; {formatDateKey(h.dateKey)} — {h.name}</p>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-ink-muted">Select valid dates to calculate net working days.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: My Requests */}
      {tab === "history" && data.canApply && (
        <div className="card-surface overflow-hidden">
          {data.myRequests.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="h-5 w-5" />}
              title="No leave requests yet"
              description="Submitted leave requests and approval remarks will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                    <th className="py-3 px-5">Type</th>
                    <th className="py-3 px-3">Dates</th>
                    <th className="py-3 px-3">Days</th>
                    <th className="py-3 px-3">Reason &amp; Handover</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-xs">
                  {data.myRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-canvas/50">
                      <td className="py-3.5 px-5 font-semibold text-navy-900 whitespace-nowrap">
                        {LEAVE_TYPE_LABELS[req.leaveType]}
                        <span className="block text-[10px] font-normal text-ink-muted">{req.dayType.replace("_", " ")}</span>
                      </td>
                      <td className="py-3.5 px-3 tabular-nums whitespace-nowrap">
                        {formatDateKey(req.fromDate)}
                        {req.toDate !== req.fromDate && ` – ${formatDateKey(req.toDate)}`}
                      </td>
                      <td className="py-3.5 px-3 font-bold tabular-nums">{req.totalDays}</td>
                      <td className="py-3.5 px-3 max-w-md">
                        <p className="text-ink leading-relaxed">{req.reason}</p>
                        {req.handoverTo && <p className="text-[11px] text-ink-muted mt-1">Handover: {req.handoverTo.name}</p>}
                        {req.reviewRemarks && (
                          <p className="text-[11px] text-navy-900 bg-navy-50 rounded-md px-2 py-1 mt-1.5">
                            {req.reviewedBy?.name || "Approver"}: {req.reviewRemarks}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-3"><StatusBadge status={req.status} /></td>
                      <td className="py-3.5 px-5 text-right">
                        {req.status === "PENDING" && (
                          <button type="button" onClick={() => handleCancel(req.id)} className="text-xs font-semibold text-rose-700 hover:underline">
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB: Team Approvals (Founders / Admin / Managers) */}
      {tab === "approvals" && data.canApprove && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {["ALL", "PENDING", "APPROVED", "REJECTED"].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === st ? "bg-navy-900 text-white" : "bg-white border border-line text-ink-muted hover:text-ink"
                }`}
              >
                {st === "ALL" ? "All Requests" : st.charAt(0) + st.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          {filteredTeamRequests.length === 0 ? (
            <div className="card-surface">
              <EmptyState
                icon={<CheckCircle2 className="h-5 w-5" />}
                title="No leave requests in this view"
                description="When employees submit leave applications, they will appear here immediately for Founder/Manager approval."
              />
            </div>
          ) : (
            filteredTeamRequests.map((req) => (
              <div key={req.id} className="card-surface p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <Avatar name={req.user?.name || "Staff"} src={req.user?.avatarUrl} size="md" />
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-navy-900">{req.user?.name}</p>
                      <span className="font-mono text-[11px] text-ink-muted">{req.user?.empCode}</span>
                      <StatusBadge status={req.status} />
                    </div>
                    <p className="text-xs font-semibold text-ink tabular-nums">
                      {LEAVE_TYPE_LABELS[req.leaveType]} &middot; {req.totalDays} day(s) &middot;{" "}
                      {formatDateKey(req.fromDate)}
                      {req.toDate !== req.fromDate && ` to ${formatDateKey(req.toDate)}`}
                    </p>
                    <p className="text-xs text-ink-muted leading-relaxed max-w-2xl">{req.reason}</p>
                    <div className="flex flex-wrap gap-3 text-[11px] text-ink-muted pt-1">
                      {req.applicantRemaining !== null && (
                        <span>Remaining {req.leaveType}: <strong className="text-ink tabular-nums">{req.applicantRemaining}d</strong></span>
                      )}
                      {req.handoverTo && <span>Handover: <strong className="text-ink">{req.handoverTo.name}</strong></span>}
                      {req.teamConflicts && req.teamConflicts > 0 ? (
                        <span className="text-amber-800 font-semibold">
                          {req.teamConflicts} teammate(s) already on leave overlapping these dates
                        </span>
                      ) : null}
                    </div>
                    {req.reviewRemarks && (
                      <p className="text-[11px] text-navy-900 bg-navy-50 rounded-lg px-3 py-1.5 inline-block mt-1">
                        {req.reviewedBy?.name}: {req.reviewRemarks}
                      </p>
                    )}
                  </div>
                </div>

                {req.status === "PENDING" && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setReviewTarget(req);
                        setReviewAction("REJECT");
                        setReviewRemarks("");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 px-3.5 py-2 text-xs font-semibold text-ink-muted transition-colors"
                    >
                      <XCircle className="h-4 w-4" />
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewTarget(req);
                        setReviewAction("APPROVE");
                        setReviewRemarks("");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-4 py-2 text-xs font-semibold text-white transition-transform active:scale-[0.96]"
                    >
                      <CheckCircle2 className="h-4 w-4 text-gold-500" />
                      Approve
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: Staff Leave Balances Overview */}
      {tab === "balances" && data.canApprove && (
        <div className="card-surface overflow-hidden">
          <div className="px-5 py-4 border-b border-line">
            <h2 className="text-sm font-bold text-navy-900">Employee Leave Balances ({data.year})</h2>
            <p className="text-xs text-ink-muted">Live remaining / allocated leave quotas for all active employees.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                  <th className="py-3 px-5">Employee</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3 text-center">Casual (CL)</th>
                  <th className="py-3 px-3 text-center">Sick (SL)</th>
                  <th className="py-3 px-3 text-center">Earned (EL)</th>
                  <th className="py-3 px-5 text-center">WFH</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line tabular-nums">
                {(data.employeeBalances || []).map((emp) => (
                  <tr key={emp.id} className="hover:bg-canvas/50">
                    <td className="py-3 px-5">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={emp.name} src={emp.avatarUrl} size="sm" />
                        <div>
                          <p className="font-semibold text-ink">{emp.name}</p>
                          <p className="text-[11px] font-mono text-ink-muted">{emp.empCode}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-ink-muted">{emp.department}</td>
                    <td className="py-3 px-3 text-center font-semibold">{emp.CL.remaining} / {emp.CL.allocated}</td>
                    <td className="py-3 px-3 text-center font-semibold">{emp.SL.remaining} / {emp.SL.allocated}</td>
                    <td className="py-3 px-3 text-center font-semibold">{emp.EL.remaining} / {emp.EL.allocated}</td>
                    <td className="py-3 px-5 text-center font-semibold">{emp.WFH.remaining} / {emp.WFH.allocated}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Review Decision Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={`${reviewAction === "APPROVE" ? "Approve" : "Reject"} Leave — ${reviewTarget?.user?.name || ""}`}
        description={
          reviewTarget
            ? `${reviewTarget.leaveType} (${reviewTarget.totalDays} day(s)) from ${formatDateKey(reviewTarget.fromDate)} to ${formatDateKey(reviewTarget.toDate)}`
            : ""
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={submitReview} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1.5">Professional Review Remarks</label>
            <textarea
              required
              minLength={3}
              rows={3}
              value={reviewRemarks}
              onChange={(e) => setReviewRemarks(e.target.value)}
              placeholder={
                reviewAction === "APPROVE"
                  ? "e.g. Approved. Handover noted with team."
                  : "e.g. Client delivery deadline — please reschedule dates."
              }
              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink"
            />
          </div>
          {reviewAction === "APPROVE" && (
            <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
              Approving deducts the balance and automatically marks ON_LEAVE across working days on the attendance calendar.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReviewTarget(null)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">
              Cancel
            </button>
            <button
              type="submit"
              disabled={reviewBusy}
              className={`rounded-xl px-4 py-2 text-xs font-semibold text-white ${
                reviewAction === "APPROVE" ? "bg-navy-900 hover:bg-navy-800" : "bg-rose-600 hover:bg-rose-700"
              }`}
            >
              {reviewBusy ? "Saving..." : reviewAction === "APPROVE" ? "Confirm Approval" : "Confirm Rejection"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
