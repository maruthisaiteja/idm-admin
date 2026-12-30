"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  LogIn,
  LogOut,
  Plus,
  Trash2,
  Users,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Avatar, EmptyState, Modal, PageSkeleton, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import {
  formatDateKey,
  formatDuration,
  formatTimeIST,
  getCurrentMonthIST,
  getTodayISTKey,
} from "@/lib/time";
import { csvEscape } from "@/lib/utils";

interface CalendarDay {
  dateKey: string;
  dayNumber: number;
  dayOfWeek: number;
  isToday: boolean;
  isFuture: boolean;
  isWeekOff: boolean;
  holidayName: string | null;
  leaveType: string | null;
  displayStatus: string;
  record: {
    id: string;
    status: string;
    checkInTime: string | null;
    checkOutTime: string | null;
    workMinutes: number;
    workMode: string;
    isLate: boolean;
    lateByMinutes: number;
    note: string | null;
    isRegularized: boolean;
  } | null;
}

interface CalendarResponse {
  month: string;
  today: string;
  user: { id: string; name: string; empCode: string; designation: string };
  days: CalendarDay[];
  summary: {
    totalCalendarDays: number;
    totalWorkingDays: number;
    elapsedWorkingDays: number;
    presentDays: number;
    lateDays: number;
    halfDays: number;
    paidLeaveDays: number;
    lopDays: number;
    absentDays: number;
    holidayCount: number;
    weekOffCount: number;
    payableDays: number;
    attendanceRate: number;
    totalWorkMinutes: number;
  };
}

interface TodayResponse {
  todayKey: string;
  isWeekOff: boolean;
  holiday: { name: string; type: string } | null;
  approvedLeave: { leaveType: string; dayType: string } | null;
  attendance: {
    id: string;
    status: string;
    checkInTime: string | null;
    checkOutTime: string | null;
    workMinutes: number;
    workMode: string;
    isLate: boolean;
    lateByMinutes: number;
    note: string | null;
  } | null;
  canCheckIn: boolean;
  canCheckOut: boolean;
  policy: {
    officeStartTime: string;
    officeEndTime: string;
    gracePeriodMins: number;
    halfDayHours: number;
    fullDayHours: number;
  };
}

interface TeamRow {
  id: string;
  empCode: string;
  name: string;
  designation: string;
  department: string;
  avatarUrl: string | null;
  status: string;
  leaveType: string | null;
  attendance: {
    checkInTime: string | null;
    checkOutTime: string | null;
    workMinutes: number;
    workMode: string;
    isLate: boolean;
    lateByMinutes: number;
  } | null;
}

interface RegRequest {
  id: string;
  dateKey: string;
  requestedStatus: string;
  requestedCheckIn: string | null;
  requestedCheckOut: string | null;
  reason: string;
  status: string;
  reviewRemarks: string | null;
  user: { id: string; name: string; empCode: string; avatarUrl: string | null };
  reviewedBy?: { name: string } | null;
}

const DAY_CELL_STYLE: Record<string, string> = {
  PRESENT: "bg-emerald-50 border-emerald-200 text-emerald-900",
  LATE: "bg-amber-50 border-amber-200 text-amber-900",
  HALF_DAY: "bg-sky-50 border-sky-200 text-sky-900",
  ON_LEAVE: "bg-violet-50 border-violet-200 text-violet-900",
  ABSENT: "bg-rose-50 border-rose-200 text-rose-900",
  HOLIDAY: "bg-gold-soft border-amber-300 text-gold-ink",
  WEEK_OFF: "bg-slate-100 border-slate-200 text-slate-500",
  UNMARKED: "bg-white border-navy-900/30 text-navy-900",
  UPCOMING: "bg-white border-line text-slate-400",
  BEFORE_JOINING: "bg-slate-50 border-line text-slate-300",
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function AttendancePage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const isExecutive = user?.role === "FOUNDER" || user?.role === "ADMIN";
  const canSelf = !isExecutive && can("attendance.self");
  const canViewTeam = can("attendance.view_all");
  const canOverride = can("attendance.override");
  const canManageHolidays = can("holidays.manage");

  const [tab, setTab] = useState<"my" | "team" | "regularize" | "holidays">(
    isExecutive ? "team" : "my"
  );
  const [holidays, setHolidays] = useState<Array<{ id: string; dateKey: string; name: string; type: string; description: string | null; createdByName: string | null }>>([]);
  const [newHoliday, setNewHoliday] = useState({ dateKey: "", name: "", type: "CUSTOM", description: "" });
  const [month, setMonth] = useState(getCurrentMonthIST());
  const [todayData, setTodayData] = useState<TodayResponse | null>(null);
  const [calendar, setCalendar] = useState<CalendarResponse | null>(null);
  const [teamDate, setTeamDate] = useState(getTodayISTKey());
  const [teamRoster, setTeamRoster] = useState<TeamRow[]>([]);
  const [teamStats, setTeamStats] = useState({ total: 0, present: 0, late: 0, halfDay: 0, onLeave: 0, absentOrUnmarked: 0 });
  const [teamMeta, setTeamMeta] = useState<{ isWeekOff: boolean; holiday: { name: string } | null }>({ isWeekOff: false, holiday: null });
  const [regRequests, setRegRequests] = useState<RegRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const [workMode, setWorkMode] = useState<"OFFICE" | "WFH" | "CLIENT_SITE">("OFFICE");
  const [punchNote, setPunchNote] = useState("");
  const [punchBusy, setPunchBusy] = useState(false);
  const [selectedDay, setSelectedDay] = useState<CalendarDay | null>(null);

  // Override Modal
  const [overrideTarget, setOverrideTarget] = useState<TeamRow | null>(null);
  const [overrideForm, setOverrideForm] = useState({
    status: "PRESENT",
    checkInHHmm: "09:30",
    checkOutHHmm: "18:30",
    workMode: "OFFICE",
    reason: "",
  });

  // Regularization Request Form
  const [regForm, setRegForm] = useState({
    dateKey: "",
    requestedStatus: "PRESENT",
    requestedCheckIn: "09:30",
    requestedCheckOut: "18:30",
    reason: "",
  });

  const loadMyData = useCallback(async () => {
    if (!canSelf) return;
    const [tRes, cRes] = await Promise.all([
      fetch("/api/attendance/today", { cache: "no-store" }),
      fetch(`/api/attendance/calendar?month=${month}`, { cache: "no-store" }),
    ]);
    if (tRes.ok) setTodayData(await tRes.json());
    if (cRes.ok) setCalendar(await cRes.json());
  }, [canSelf, month]);

  const loadHolidays = useCallback(async () => {
    const res = await fetch("/api/holidays", { cache: "no-store" });
    if (res.ok) setHolidays((await res.json()).holidays || []);
  }, []);

  const loadTeamData = useCallback(async () => {
    if (!canViewTeam) return;
    const res = await fetch(`/api/attendance/team?date=${teamDate}`, { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setTeamRoster(d.roster || []);
      setTeamStats(d.stats);
      setTeamMeta({ isWeekOff: d.isWeekOff, holiday: d.holiday });
    }
  }, [canViewTeam, teamDate]);

  const loadRegData = useCallback(async () => {
    const res = await fetch("/api/attendance/regularize", { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setRegRequests(d.requests || []);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await Promise.all([loadMyData(), loadTeamData(), loadRegData(), loadHolidays()]);
      } finally {
        setLoading(false);
      }
    })();
  }, [loadMyData, loadTeamData, loadRegData, loadHolidays]);

  const addHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newHoliday),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Could not add holiday", json.error);
    toast.success("Custom holiday added", `${json.holiday.name} (${json.holiday.dateKey})`);
    setNewHoliday({ dateKey: "", name: "", type: "CUSTOM", description: "" });
    await Promise.all([loadHolidays(), loadTeamData()]);
  };

  const deleteHoliday = async (id: string) => {
    const res = await fetch(`/api/holidays/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Holiday removed");
      await Promise.all([loadHolidays(), loadTeamData()]);
    }
  };

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonth(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`);
  };

  const handleCheckIn = async () => {
    setPunchBusy(true);
    try {
      const res = await fetch("/api/attendance/today", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workMode, note: punchNote.trim() || undefined }),
      });
      const json = await res.json();
      if (!res.ok) return toast.error("Unable to check in", json.error);
      toast.success(json.message);
      setPunchNote("");
      await Promise.all([loadMyData(), loadTeamData()]);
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
        body: JSON.stringify({ note: punchNote.trim() || undefined }),
      });
      const json = await res.json();
      if (!res.ok) return toast.error("Unable to check out", json.error);
      toast.success("Checked out successfully", `Total worked: ${formatDuration(json.attendance.workMinutes)}`);
      setPunchNote("");
      await Promise.all([loadMyData(), loadTeamData()]);
    } finally {
      setPunchBusy(false);
    }
  };

  const exportCalendarCSV = () => {
    if (!calendar) return;
    const headers = ["Date", "Day", "Status", "Check In (IST)", "Check Out (IST)", "Work Minutes", "Mode", "Holiday/Leave"];
    const rows = calendar.days.map((d) => [
      d.dateKey,
      WEEKDAYS[d.dayOfWeek],
      d.displayStatus,
      d.record?.checkInTime ? formatTimeIST(d.record.checkInTime) : "",
      d.record?.checkOutTime ? formatTimeIST(d.record.checkOutTime) : "",
      d.record?.workMinutes ?? 0,
      d.record?.workMode ?? "",
      d.holidayName || d.leaveType || "",
    ]);
    const csv = [headers, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${calendar.user.empCode}-${calendar.month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const submitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget) return;
    const res = await fetch("/api/attendance/override", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: overrideTarget.id,
        dateKey: teamDate,
        ...overrideForm,
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Override failed", json.error);
    toast.success("Attendance updated", `${overrideTarget.name} marked ${overrideForm.status} for ${teamDate}`);
    setOverrideTarget(null);
    await Promise.all([loadTeamData(), loadMyData()]);
  };

  const submitRegularization = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/attendance/regularize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(regForm),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Request failed", json.error);
    toast.success("Regularization submitted", "Your manager will review this request.");
    setRegForm({ dateKey: "", requestedStatus: "PRESENT", requestedCheckIn: "09:30", requestedCheckOut: "18:30", reason: "" });
    loadRegData();
  };

  const reviewRegularization = async (id: string, action: "APPROVE" | "REJECT") => {
    const remarks =
      action === "APPROVE" ? "Verified and approved." : "Could not verify missed punch details.";
    const res = await fetch(`/api/attendance/regularize/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reviewRemarks: remarks }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Review failed", json.error);
    toast.success(action === "APPROVE" ? "Regularization approved" : "Regularization rejected");
    await Promise.all([loadRegData(), loadTeamData(), loadMyData()]);
  };

  if (loading || (canSelf && (!todayData || !calendar))) return <PageSkeleton />;

  const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(Number(month.split("-")[0]), Number(month.split("-")[1]) - 1, 1))
  );
  const leadingEmptyCells = calendar?.days[0]?.dayOfWeek ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">
            {isExecutive ? "Staff Attendance & Custom Holidays" : "Attendance Management"}
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            {isExecutive
              ? "Monitor daily staff attendance, adjust records with audit trail, and declare custom company holidays."
              : "Strict same-day IST check-in with automatic Sunday, holiday & leave integration."}
          </p>
        </div>

        {/* Tabs */}
        <div className="inline-flex flex-wrap rounded-xl bg-white border border-line p-1 self-start">
          {canSelf && (
            <button
              type="button"
              onClick={() => setTab("my")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                tab === "my" ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
              }`}
            >
              My Attendance
            </button>
          )}
          {canViewTeam && (
            <button
              type="button"
              onClick={() => setTab("team")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                tab === "team" ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Team Register
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab("regularize")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === "regularize" ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
            }`}
          >
            Regularizations
          </button>
          {canManageHolidays && (
            <button
              type="button"
              onClick={() => setTab("holidays")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                tab === "holidays" ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              Custom Holidays
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: My Attendance */}
      {tab === "my" && canSelf && todayData && calendar && (
        <div className="space-y-6">
          {/* Same-Day Check-In Panel */}
          <div className="card-surface p-5 sm:p-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <CalendarCheck2 className="h-5 w-5 text-navy-900" />
                  <h2 className="text-base font-bold text-navy-900">
                    {formatDateKey(todayData.todayKey, { weekday: true })}
                  </h2>
                  <span className="text-[11px] font-mono bg-canvas border border-line rounded-md px-2 py-0.5 text-ink-muted">
                    IST Only
                  </span>
                </div>
                <p className="text-xs text-ink-muted">
                  Shift window: {todayData.policy.officeStartTime} – {todayData.policy.officeEndTime} &middot; Grace: {todayData.policy.gracePeriodMins} min &middot; Full day: {todayData.policy.fullDayHours} hrs
                </p>
                {todayData.isWeekOff && (
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-slate-100 border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Today is a scheduled weekly off. Marking attendance is closed.
                  </div>
                )}
                {todayData.holiday && (
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-gold-soft border border-amber-200 px-3 py-1.5 text-xs font-medium text-gold-ink">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Official Holiday: {todayData.holiday.name}. Attendance marking is closed.
                  </div>
                )}
                {todayData.approvedLeave && (
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-violet-50 border border-violet-200 px-3 py-1.5 text-xs font-medium text-violet-800">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Approved {todayData.approvedLeave.leaveType} leave ({todayData.approvedLeave.dayType.replace("_", " ")}) is active today.
                  </div>
                )}
                {todayData.attendance?.checkInTime && (
                  <div className="flex flex-wrap items-center gap-4 pt-2 text-xs">
                    <span className="tabular-nums">
                      Check In: <strong className="text-navy-900">{formatTimeIST(todayData.attendance.checkInTime)}</strong>
                    </span>
                    <span className="tabular-nums">
                      Check Out: <strong className="text-navy-900">{formatTimeIST(todayData.attendance.checkOutTime)}</strong>
                    </span>
                    <span className="tabular-nums">
                      Mode: <strong className="text-navy-900">{todayData.attendance.workMode}</strong>
                    </span>
                    <StatusBadge status={todayData.attendance.status} />
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                {(todayData.canCheckIn || todayData.canCheckOut) && (
                  <input
                    type="text"
                    value={punchNote}
                    onChange={(e) => setPunchNote(e.target.value)}
                    placeholder="Optional note (e.g. client visit)"
                    className="rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink placeholder:text-slate-400 focus:border-navy-900 focus:outline-none sm:w-52"
                  />
                )}
                {todayData.canCheckIn && (
                  <>
                    <select
                      value={workMode}
                      onChange={(e) => setWorkMode(e.target.value as "OFFICE" | "WFH" | "CLIENT_SITE")}
                      className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink focus:border-navy-900 focus:outline-none"
                    >
                      <option value="OFFICE">Office</option>
                      <option value="WFH">Work From Home</option>
                      <option value="CLIENT_SITE">Client Site</option>
                    </select>
                    <button
                      type="button"
                      disabled={punchBusy}
                      onClick={handleCheckIn}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-semibold text-xs px-5 py-2.5 transition-transform active:scale-[0.96] disabled:opacity-60"
                    >
                      <LogIn className="h-4 w-4 text-gold-500" />
                      {punchBusy ? "Saving..." : "Mark Present"}
                    </button>
                  </>
                )}
                {todayData.canCheckOut && (
                  <button
                    type="button"
                    disabled={punchBusy}
                    onClick={handleCheckOut}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-gold-500 hover:bg-gold-600 text-navy-950 font-bold text-xs px-5 py-2.5 transition-transform active:scale-[0.96] disabled:opacity-60"
                  >
                    <LogOut className="h-4 w-4" />
                    {punchBusy ? "Saving..." : "Check Out"}
                  </button>
                )}
                {todayData.attendance?.checkOutTime && (
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" />
                    Completed ({formatDuration(todayData.attendance.workMinutes)})
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Monthly Payroll Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: "Working Days", value: calendar.summary.totalWorkingDays, sub: `${calendar.summary.weekOffCount} Sun / ${calendar.summary.holidayCount} Hol` },
              { label: "Present", value: calendar.summary.presentDays, sub: `${calendar.summary.lateDays} late marks` },
              { label: "Half Days", value: calendar.summary.halfDays, sub: "Under 4.5 hrs" },
              { label: "Paid Leaves", value: calendar.summary.paidLeaveDays, sub: `${calendar.summary.lopDays} LOP` },
              { label: "Absent", value: calendar.summary.absentDays, sub: "Past unmarked" },
              { label: "Payable Days", value: calendar.summary.payableDays, sub: `${calendar.summary.attendanceRate}% rate` },
            ].map((item) => (
              <div key={item.label} className="card-surface p-4">
                <p className="text-[11px] font-medium text-ink-muted">{item.label}</p>
                <p className="text-xl font-bold text-navy-900 tabular-nums mt-1">{item.value}</p>
                <p className="text-[11px] text-ink-muted mt-0.5 tabular-nums">{item.sub}</p>
              </div>
            ))}
          </div>

          {/* Interactive Monthly Calendar */}
          <div className="card-surface p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Previous month"
                  className="rounded-lg border border-line p-1.5 hover:bg-canvas transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <h3 className="text-base font-bold text-navy-900 min-w-[150px] text-center">{monthLabel}</h3>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Next month"
                  className="rounded-lg border border-line p-1.5 hover:bg-canvas transition-colors"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={exportCalendarCSV}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white hover:bg-canvas px-3 py-2 text-xs font-semibold text-ink transition-colors self-start"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>

            <div className="grid grid-cols-7 gap-2 mb-2">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className={`text-center text-[11px] font-semibold py-1 ${wd === "Sun" ? "text-slate-400" : "text-ink-muted"}`}>
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: leadingEmptyCells }).map((_, idx) => (
                <div key={`empty-${idx}`} className="h-20 sm:h-24 rounded-xl" />
              ))}
              {calendar.days.map((d) => (
                <button
                  key={d.dateKey}
                  type="button"
                  onClick={() => setSelectedDay(d)}
                  className={`h-20 sm:h-24 rounded-xl border p-2 text-left flex flex-col justify-between transition-shadow hover:shadow-sm ${
                    DAY_CELL_STYLE[d.displayStatus] || "bg-white border-line"
                  } ${d.isToday ? "ring-2 ring-navy-900 ring-offset-1" : ""}`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="text-xs font-bold tabular-nums">{d.dayNumber}</span>
                    {d.isToday && <span className="text-[9px] font-bold bg-navy-900 text-gold-500 rounded px-1">Today</span>}
                  </div>
                  <div className="space-y-0.5 w-full">
                    <p className="text-[10px] font-semibold truncate">
                      {d.holidayName
                        ? d.holidayName
                        : d.displayStatus === "WEEK_OFF"
                        ? "Sunday Off"
                        : d.displayStatus === "ON_LEAVE"
                        ? `Leave (${d.leaveType || ""})`
                        : d.displayStatus === "UPCOMING" || d.displayStatus === "BEFORE_JOINING"
                        ? ""
                        : d.displayStatus.replace("_", " ")}
                    </p>
                    {d.record?.checkInTime && (
                      <p className="text-[9px] opacity-80 tabular-nums truncate hidden sm:block">
                        {formatTimeIST(d.record.checkInTime)}
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>

            {/* Color Legend */}
            <div className="flex flex-wrap gap-3 mt-5 pt-4 border-t border-line text-[11px] font-medium text-ink-muted">
              {[
                { label: "Present", cls: "bg-emerald-500" },
                { label: "Late", cls: "bg-amber-500" },
                { label: "Half Day", cls: "bg-sky-500" },
                { label: "On Leave", cls: "bg-violet-500" },
                { label: "Holiday", cls: "bg-gold-500" },
                { label: "Sunday / Week Off", cls: "bg-slate-400" },
                { label: "Absent", cls: "bg-rose-500" },
              ].map((l) => (
                <span key={l.label} className="inline-flex items-center gap-1.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${l.cls}`} />
                  {l.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Team Register (Manager / Founder / Admin) */}
      {tab === "team" && canViewTeam && (
        <div className="space-y-5">
          <div className="card-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label htmlFor="team-date" className="text-xs font-semibold text-ink">Select Date:</label>
              <input
                id="team-date"
                type="date"
                value={teamDate}
                onChange={(e) => setTeamDate(e.target.value)}
                className="rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink focus:border-navy-900 focus:outline-none"
              />
              {teamMeta.holiday && <StatusBadge status="HOLIDAY" label={teamMeta.holiday.name} />}
              {teamMeta.isWeekOff && !teamMeta.holiday && <StatusBadge status="WEEK_OFF" label="Sunday Off" />}
            </div>
            <div className="flex flex-wrap gap-3 text-xs font-semibold tabular-nums">
              <span className="text-emerald-700">{teamStats.present} Present</span>
              <span className="text-amber-700">{teamStats.late} Late</span>
              <span className="text-violet-700">{teamStats.onLeave} Leave</span>
              <span className="text-rose-700">{teamStats.absentOrUnmarked} Absent/Unmarked</span>
            </div>
          </div>

          <div className="card-surface overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                    <th className="py-3 px-5">Employee</th>
                    <th className="py-3 px-3">Department</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Check In</th>
                    <th className="py-3 px-3">Check Out</th>
                    <th className="py-3 px-3">Logged</th>
                    <th className="py-3 px-3">Mode</th>
                    {canOverride && <th className="py-3 px-5 text-right">Adjust</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-xs">
                  {teamRoster.map((row) => (
                    <tr key={row.id} className="hover:bg-canvas/50 transition-colors">
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={row.name} src={row.avatarUrl} size="sm" />
                          <div>
                            <p className="font-semibold text-ink">{row.name}</p>
                            <p className="text-[11px] text-ink-muted font-mono">{row.empCode}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-ink-muted">{row.department}</td>
                      <td className="py-3 px-3">
                        <StatusBadge status={row.status} label={row.leaveType ? `Leave (${row.leaveType})` : undefined} />
                      </td>
                      <td className="py-3 px-3 tabular-nums">{formatTimeIST(row.attendance?.checkInTime)}</td>
                      <td className="py-3 px-3 tabular-nums">{formatTimeIST(row.attendance?.checkOutTime)}</td>
                      <td className="py-3 px-3 tabular-nums">{row.attendance?.workMinutes ? formatDuration(row.attendance.workMinutes) : "—"}</td>
                      <td className="py-3 px-3 text-ink-muted">{row.attendance?.workMode || "—"}</td>
                      {canOverride && (
                        <td className="py-3 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setOverrideTarget(row);
                              setOverrideForm({
                                status: row.status === "UNMARKED" ? "PRESENT" : row.status,
                                checkInHHmm: "09:30",
                                checkOutHHmm: "18:30",
                                workMode: row.attendance?.workMode || "OFFICE",
                                reason: "",
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-line bg-white hover:bg-canvas px-2.5 py-1 text-[11px] font-semibold text-navy-900 transition-colors"
                          >
                            <Edit3 className="h-3 w-3" />
                            Override
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Regularizations */}
      {tab === "regularize" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5">
            <form onSubmit={submitRegularization} className="card-surface p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold text-navy-900">Request Attendance Regularization</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Missed a check-in or worked from a client site? Submit a justification for manager approval.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Past Date</label>
                <input
                  type="date"
                  required
                  max={getTodayISTKey()}
                  value={regForm.dateKey}
                  onChange={(e) => setRegForm((p) => ({ ...p, dateKey: e.target.value }))}
                  className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink focus:border-navy-900 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Status</label>
                  <select
                    value={regForm.requestedStatus}
                    onChange={(e) => setRegForm((p) => ({ ...p, requestedStatus: e.target.value }))}
                    className="w-full rounded-xl border border-line bg-white px-2.5 py-2 text-xs text-ink focus:border-navy-900 focus:outline-none"
                  >
                    <option value="PRESENT">Present</option>
                    <option value="HALF_DAY">Half Day</option>
                    <option value="WFH">WFH</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">In (IST)</label>
                  <input
                    type="time"
                    value={regForm.requestedCheckIn}
                    onChange={(e) => setRegForm((p) => ({ ...p, requestedCheckIn: e.target.value }))}
                    className="w-full rounded-xl border border-line bg-white px-2.5 py-2 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Out (IST)</label>
                  <input
                    type="time"
                    value={regForm.requestedCheckOut}
                    onChange={(e) => setRegForm((p) => ({ ...p, requestedCheckOut: e.target.value }))}
                    className="w-full rounded-xl border border-line bg-white px-2.5 py-2 text-xs text-ink"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Reason</label>
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  value={regForm.reason}
                  onChange={(e) => setRegForm((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="Describe why the punch was missed or needs adjustment..."
                  className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink focus:border-navy-900 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold py-2.5 transition-transform active:scale-[0.96]"
              >
                Submit Regularization Request
              </button>
            </form>
          </div>

          <div className="lg:col-span-7">
            <div className="card-surface overflow-hidden">
              <div className="px-5 py-4 border-b border-line">
                <h2 className="text-base font-bold text-navy-900">
                  {canOverride ? "Team Regularization Queue" : "My Regularization History"}
                </h2>
              </div>
              {regRequests.length === 0 ? (
                <EmptyState
                  icon={<CalendarCheck2 className="h-5 w-5" />}
                  title="No regularization requests"
                  description="Missed punch adjustments will appear here with approval status."
                />
              ) : (
                <div className="divide-y divide-line">
                  {regRequests.map((r) => (
                    <div key={r.id} className="p-4 sm:px-5 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={r.user.name} src={r.user.avatarUrl} size="sm" />
                          <div>
                            <p className="text-xs font-semibold text-ink">
                              {r.user.name} &middot; <span className="tabular-nums">{formatDateKey(r.dateKey)}</span>
                            </p>
                            <p className="text-[11px] text-ink-muted tabular-nums">
                              Requested {r.requestedStatus} ({r.requestedCheckIn || "—"} – {r.requestedCheckOut || "—"})
                            </p>
                          </div>
                        </div>
                        <StatusBadge status={r.status} />
                      </div>
                      <p className="text-xs text-ink-muted leading-relaxed">{r.reason}</p>
                      {r.reviewRemarks && (
                        <p className="text-[11px] text-navy-900 bg-navy-50 rounded-lg px-3 py-1.5">
                          Reviewer: {r.reviewRemarks}
                        </p>
                      )}
                      {canOverride && r.status === "PENDING" && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => reviewRegularization(r.id, "APPROVE")}
                            className="rounded-lg bg-navy-900 text-white px-3 py-1 text-[11px] font-semibold hover:bg-navy-800"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => reviewRegularization(r.id, "REJECT")}
                            className="rounded-lg border border-line px-3 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Founder / Admin Custom Holidays */}
      {tab === "holidays" && canManageHolidays && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={addHoliday} className="lg:col-span-4 card-surface p-5 space-y-3.5 h-fit">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-navy-900" />
              <h2 className="text-sm font-bold text-navy-900">Declare Custom Holiday</h2>
            </div>
            <p className="text-xs text-ink-muted">
              Custom holidays automatically block employee attendance check-ins and exclude that date from leave day calculations.
            </p>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Holiday Date</label>
              <input
                type="date"
                required
                value={newHoliday.dateKey}
                onChange={(e) => setNewHoliday((p) => ({ ...p, dateKey: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Holiday Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Company Annual Day"
                value={newHoliday.name}
                onChange={(e) => setNewHoliday((p) => ({ ...p, name: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Type</label>
              <select
                value={newHoliday.type}
                onChange={(e) => setNewHoliday((p) => ({ ...p, type: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
              >
                <option value="CUSTOM">Founder Custom Holiday</option>
                <option value="COMPANY">Company Holiday</option>
                <option value="REGIONAL">Regional / Telangana</option>
                <option value="NATIONAL">National Public Holiday</option>
                <option value="OPTIONAL">Optional</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Description (optional)</label>
              <input
                type="text"
                placeholder="Reason or note for staff"
                value={newHoliday.description}
                onChange={(e) => setNewHoliday((p) => ({ ...p, description: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white py-2.5 text-xs font-semibold"
            >
              <Plus className="h-4 w-4 text-gold-500" />
              Add Custom Holiday
            </button>
          </form>

          <div className="lg:col-span-8 card-surface overflow-hidden">
            <div className="px-5 py-4 border-b border-line">
              <h2 className="text-sm font-bold text-navy-900">Holiday Calendar ({holidays.length})</h2>
              <p className="text-xs text-ink-muted">Official &amp; Founder-declared holidays synced across Attendance and Leaves.</p>
            </div>
            <div className="divide-y divide-line max-h-[540px] overflow-y-auto">
              {holidays.map((h) => (
                <div key={h.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-ink">{h.name}</p>
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      {formatDateKey(h.dateKey, { weekday: true })}
                      {h.createdByName && h.createdByName !== "System" ? ` · Declared by ${h.createdByName}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <StatusBadge status="HOLIDAY" label={h.type === "CUSTOM" ? "Custom" : h.type} />
                    <button
                      type="button"
                      onClick={() => deleteHoliday(h.id)}
                      aria-label={`Delete ${h.name}`}
                      className="text-slate-400 hover:text-rose-600 p-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Day Detail Modal */}
      <Modal
        open={Boolean(selectedDay)}
        onClose={() => setSelectedDay(null)}
        title={selectedDay ? formatDateKey(selectedDay.dateKey, { weekday: true }) : ""}
        description="Daily attendance breakdown"
        maxWidth="max-w-md"
      >
        {selectedDay && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-ink-muted">Status</span>
              <StatusBadge status={selectedDay.displayStatus} />
            </div>
            {selectedDay.holidayName && (
              <div className="rounded-xl bg-gold-soft border border-amber-200 px-3.5 py-2.5 text-gold-ink font-medium">
                Holiday: {selectedDay.holidayName}
              </div>
            )}
            {selectedDay.record ? (
              <div className="rounded-xl bg-canvas border border-line p-4 space-y-2 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-ink-muted">Check In</span>
                  <span className="font-semibold text-ink">{formatTimeIST(selectedDay.record.checkInTime)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Check Out</span>
                  <span className="font-semibold text-ink">{formatTimeIST(selectedDay.record.checkOutTime)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Duration</span>
                  <span className="font-semibold text-ink">{formatDuration(selectedDay.record.workMinutes)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Work Mode</span>
                  <span className="font-semibold text-ink">{selectedDay.record.workMode}</span>
                </div>
                {selectedDay.record.note && (
                  <p className="pt-2 border-t border-line text-ink-muted">{selectedDay.record.note}</p>
                )}
              </div>
            ) : (
              <p className="text-ink-muted">No punch timestamp recorded for this date.</p>
            )}
          </div>
        )}
      </Modal>

      {/* Admin/Manager Override Modal */}
      <Modal
        open={Boolean(overrideTarget)}
        onClose={() => setOverrideTarget(null)}
        title={`Override Attendance — ${overrideTarget?.name || ""}`}
        description={`Adjusting IST date ${teamDate}. All overrides are logged in Audit History.`}
      >
        <form onSubmit={submitOverride} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Status</label>
              <select
                value={overrideForm.status}
                onChange={(e) => setOverrideForm((p) => ({ ...p, status: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
              >
                <option value="PRESENT">Present</option>
                <option value="LATE">Late</option>
                <option value="HALF_DAY">Half Day</option>
                <option value="ON_LEAVE">On Leave</option>
                <option value="ABSENT">Absent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Mode</label>
              <select
                value={overrideForm.workMode}
                onChange={(e) => setOverrideForm((p) => ({ ...p, workMode: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
              >
                <option value="OFFICE">Office</option>
                <option value="WFH">WFH</option>
                <option value="CLIENT_SITE">Client Site</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Check In (IST)</label>
              <input
                type="time"
                value={overrideForm.checkInHHmm}
                onChange={(e) => setOverrideForm((p) => ({ ...p, checkInHHmm: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Check Out (IST)</label>
              <input
                type="time"
                value={overrideForm.checkOutHHmm}
                onChange={(e) => setOverrideForm((p) => ({ ...p, checkOutHHmm: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Mandatory Audit Reason</label>
            <textarea
              required
              minLength={5}
              rows={3}
              value={overrideForm.reason}
              onChange={(e) => setOverrideForm((p) => ({ ...p, reason: e.target.value }))}
              placeholder="Explain why this manual adjustment is required..."
              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOverrideTarget(null)}
              className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted hover:bg-canvas"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-navy-900 hover:bg-navy-800 text-white px-4 py-2 text-xs font-semibold"
            >
              Save Override
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
