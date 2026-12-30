"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BadgeCheck,
  CalendarCheck2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Lock,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import { useToast } from "@/components/ToastProvider";

const showDevDirectory =
  process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_SHOW_DEMO_HINTS === "true";

const ROLE_IDS = [
  { role: "Admin", name: "System Administrator", empId: "IDM-000", note: "Policies, RBAC & audit trail" },
  { role: "Founder", name: "Raghavendra Goud", empId: "IDM-001", note: "Approvals, holidays, quotes, billing & reports" },
  { role: "Founder", name: "Bantaram Sanvika", empId: "IDM-002", note: "Executive oversight & approvals" },
  { role: "Manager", name: "Dhanalakshmi", empId: "IDM-003", note: "Attendance, leaves, clients & billing" },
  { role: "Employee", name: "Gurram Sravani", empId: "IDM-005", note: "Same-day attendance & leave requests" },
];

export default function LoginPage() {
  const router = useRouter();
  const toast = useToast();
  const [empId, setEmpId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showIds, setShowIds] = useState(true);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ empId: empId.trim().toUpperCase(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign-in failed.");
        return;
      }
      toast.success(`Welcome back, ${data.user.name}`);
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const fillId = (id: string) => {
    setEmpId(id);
    setPassword("Idm@2026");
    setError(null);
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-canvas">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 bg-navy-900 text-white relative overflow-hidden flex-col justify-between p-12 xl:p-16">
        <div
          aria-hidden="true"
          className="absolute -bottom-32 -right-32 w-[520px] h-[520px] rounded-full bg-gold-500/8 pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-16 -right-16 w-[340px] h-[340px] rounded-full border border-gold-500/20 pointer-events-none"
        />

        <div className="relative z-10 flex items-center gap-3.5">
          <img
            src="/logo/idm-logo.jpg"
            alt="IDM Smart Tech"
            className="h-12 w-12 rounded-xl bg-white object-cover"
          />
          <div>
            <p className="text-lg font-bold tracking-tight text-white">IDM Smart Tech</p>
            <p className="text-xs text-gold-500 font-medium">AI-Powered Digital Growth Agency</p>
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <h1 className="text-4xl xl:text-[42px] font-bold leading-[1.12] tracking-tight text-white">
            Clean, simple ERP built for real company operations.
          </h1>
          <p className="text-[15px] text-white/75 leading-relaxed">
            Sign in with your IDM Employee ID to manage daily attendance, employee leaves, client accounts, proposals &amp; quotations, billing, WhatsApp reminders, and live reports.
          </p>

          <div className="grid sm:grid-cols-2 gap-4 pt-4">
            <div className="rounded-xl bg-white/6 border border-white/10 p-4">
              <CalendarCheck2 className="h-5 w-5 text-gold-500 mb-2" />
              <p className="text-sm font-semibold text-white">Attendance &amp; Holidays</p>
              <p className="text-xs text-white/65 mt-1 leading-relaxed">
                Same-day staff check-in with Sundays, official &amp; founder custom holidays.
              </p>
            </div>
            <div className="rounded-xl bg-white/6 border border-white/10 p-4">
              <FileSpreadsheet className="h-5 w-5 text-gold-500 mb-2" />
              <p className="text-sm font-semibold text-white">Quotations &amp; Billing</p>
              <p className="text-xs text-white/65 mt-1 leading-relaxed">
                Ready templates, print-ready proposals &amp; 1-click convert to invoice.
              </p>
            </div>
            <div className="rounded-xl bg-white/6 border border-white/10 p-4">
              <MessageCircle className="h-5 w-5 text-gold-500 mb-2" />
              <p className="text-sm font-semibold text-white">WhatsApp Reminders</p>
              <p className="text-xs text-white/65 mt-1 leading-relaxed">
                Before-due, on-due, and overdue payment follow-ups with delivery logs.
              </p>
            </div>
            <div className="rounded-xl bg-white/6 border border-white/10 p-4">
              <ShieldCheck className="h-5 w-5 text-gold-500 mb-2" />
              <p className="text-sm font-semibold text-white">Hardened Security</p>
              <p className="text-xs text-white/65 mt-1 leading-relaxed">
                Strict Employee ID auth, bcrypt hashing, HttpOnly JWTs &amp; audit trail.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-white/55 border-t border-white/10 pt-5">
          <span>Madhura Nagar, Shamshabad, Hyderabad</span>
          <span className="tabular-nums">+91 8519837818</span>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center items-center px-6 py-10 sm:px-10">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-3 mb-2">
            <img
              src="/logo/idm-logo.jpg"
              alt="IDM Smart Tech"
              className="h-11 w-11 rounded-xl bg-white border border-line object-cover"
            />
            <div>
              <p className="text-base font-bold text-navy-900">IDM Smart Tech</p>
              <p className="text-xs text-ink-muted">Enterprise ERP Portal</p>
            </div>
          </div>

          <div className="card-surface p-7 sm:p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-navy-900 tracking-tight">Sign in</h2>
              <p className="text-sm text-ink-muted mt-1">
                Enter your <strong className="text-ink">Employee ID</strong> and password to continue.
              </p>
            </div>

            {error && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                {error}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="empId" className="block text-xs font-semibold text-ink mb-1.5">
                  Employee ID
                </label>
                <div className="relative">
                  <BadgeCheck className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="empId"
                    type="text"
                    required
                    autoComplete="username"
                    value={empId}
                    onChange={(e) => setEmpId(e.target.value.toUpperCase())}
                    placeholder="IDM-001"
                    className="w-full rounded-xl border border-line bg-white pl-10 pr-3.5 py-2.5 text-sm font-mono uppercase tracking-wider text-ink placeholder:text-slate-400 focus:border-navy-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="password" className="block text-xs font-semibold text-ink mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-line bg-white pl-10 pr-10 py-2.5 text-sm text-ink placeholder:text-slate-400 focus:border-navy-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-semibold text-sm py-2.5 px-4 flex items-center justify-center gap-2 transition-transform active:scale-[0.96] disabled:opacity-60"
              >
                {busy ? "Signing in..." : "Sign in to Workspace"}
                {!busy && <ArrowRight className="h-4 w-4 text-gold-500" />}
              </button>
            </form>
          </div>

          {/* Employee ID Quick Reference (dev/demo only — hidden in production builds) */}
          {showDevDirectory && (
            <div className="card-surface overflow-hidden">
              <button
                type="button"
                onClick={() => setShowIds((v) => !v)}
                className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold text-ink-muted hover:text-ink transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5" />
                  Employee ID directory (Default password: Idm@2026)
                </span>
                {showIds ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {showIds && (
                <div className="border-t border-line divide-y divide-line">
                  {ROLE_IDS.map((acc) => (
                    <button
                      key={acc.empId}
                      type="button"
                      onClick={() => fillId(acc.empId)}
                      className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-canvas transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink truncate">
                          <span className="font-mono text-navy-900 mr-1.5">{acc.empId}</span>
                          {acc.name}{" "}
                          <span className="text-[10px] font-bold text-gold-ink bg-gold-soft border border-amber-200 rounded-full px-2 py-0.5 ml-1">
                            {acc.role}
                          </span>
                        </p>
                        <p className="text-[11px] text-ink-muted truncate mt-0.5">{acc.note}</p>
                      </div>
                      <span className="text-[11px] font-semibold text-navy-700 shrink-0">Fill</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
