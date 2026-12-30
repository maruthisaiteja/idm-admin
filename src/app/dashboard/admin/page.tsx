"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Calendar, Plus, Save, Shield, Trash2 } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { EmptyState, PageSkeleton, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { formatDateKey, formatDateTimeIST } from "@/lib/time";
import type { PermissionMeta } from "@/lib/types";

interface CompanySettings {
  companyName: string;
  tagline: string;
  email: string;
  phone: string;
  whatsappNumber: string;
  address: string;
  website: string;
  gstin: string;
  pan: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  upiId: string;
  invoicePrefix: string;
  defaultGstRate: number;
  officeStartTime: string;
  officeEndTime: string;
  gracePeriodMins: number;
  halfDayHours: number;
  fullDayHours: number;
  weeklyOffDaysJson: string;
  alternateSaturdayOff: boolean;
  annualCL: number;
  annualSL: number;
  annualEL: number;
  annualWFH: number;
  whatsappProvider: "SIMULATION" | "META_CLOUD" | "TWILIO";
  whatsappAutoEnabled: boolean;
}

interface HolidayRow {
  id: string;
  dateKey: string;
  name: string;
  type: string;
  description: string | null;
}

interface AuditRow {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  detailsJson: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export default function AdminConsolePage() {
  const { user, refresh: refreshAuth } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<"company" | "policy" | "holidays" | "rbac" | "gateway">("company");
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [envStatus, setEnvStatus] = useState({ metaCloudConfigured: false, twilioConfigured: false, smtpConfigured: false });
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [defs, setDefs] = useState<PermissionMeta[]>([]);
  const [matrix, setMatrix] = useState<Record<"FOUNDER" | "MANAGER" | "EMPLOYEE", Record<string, boolean>>>({
    FOUNDER: {},
    MANAGER: {},
    EMPLOYEE: {},
  });
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [newHoliday, setNewHoliday] = useState({ dateKey: "", name: "", type: "COMPANY", description: "" });

  const load = useCallback(async () => {
    try {
      const [sRes, hRes, pRes, aRes] = await Promise.all([
        fetch("/api/admin/settings", { cache: "no-store" }),
        fetch("/api/holidays", { cache: "no-store" }),
        fetch("/api/admin/permissions", { cache: "no-store" }),
        fetch("/api/admin/audit-logs", { cache: "no-store" }),
      ]);
      if (sRes.ok) {
        const sd = await sRes.json();
        setSettings(sd.settings);
        setEnvStatus(sd.envStatus);
      }
      if (hRes.ok) setHolidays((await hRes.json()).holidays || []);
      if (pRes.ok) {
        const pd = await pRes.json();
        setDefs(pd.definitions || []);
        setMatrix(pd.matrix);
      }
      if (aRes.ok) setAuditLogs((await aRes.json()).logs || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveSettings = async (patch: Record<string, unknown>) => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) return toast.error("Save failed", json.error);
      setSettings(json.settings);
      toast.success("Settings saved");
      refreshAuth();
    } finally {
      setSaving(false);
    }
  };

  const addHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newHoliday),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Could not add holiday", json.error);
    toast.success("Holiday added", `${json.holiday.name} (${json.holiday.dateKey})`);
    setNewHoliday({ dateKey: "", name: "", type: "COMPANY", description: "" });
    load();
  };

  const deleteHoliday = async (id: string) => {
    const res = await fetch(`/api/holidays/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Holiday removed");
      load();
    }
  };

  const togglePermission = (role: "FOUNDER" | "MANAGER" | "EMPLOYEE", key: string) => {
    setMatrix((prev) => ({
      ...prev,
      [role]: { ...prev[role], [key]: !prev[role]?.[key] },
    }));
  };

  const saveMatrix = async () => {
    setSaving(true);
    try {
      const updates: Array<{ role: "FOUNDER" | "MANAGER" | "EMPLOYEE"; permissionKey: string; allowed: boolean }> = [];
      for (const role of ["FOUNDER", "MANAGER", "EMPLOYEE"] as const) {
        for (const d of defs) {
          updates.push({ role, permissionKey: d.key, allowed: Boolean(matrix[role]?.[d.key]) });
        }
      }
      const res = await fetch("/api/admin/permissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      if (!res.ok) return toast.error("Failed to save permissions");
      toast.success("Role permissions updated", "Changes take effect immediately across APIs and sidebar.");
      refreshAuth();
    } finally {
      setSaving(false);
    }
  };

  if (user?.role !== "ADMIN") {
    return (
      <div className="card-surface p-10">
        <EmptyState
          icon={<Shield className="h-5 w-5" />}
          title="Administrator Access Required"
          description="Only System Admin accounts can modify company policies, holiday calendars, and RBAC permissions."
        />
      </div>
    );
  }

  if (loading || !settings) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-navy-900">Admin Console</h1>
        <p className="text-sm text-ink-muted mt-1">
          Central customization for company identity, attendance &amp; leave rules, official holidays, dynamic RBAC, and audit trails.
        </p>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap rounded-xl bg-white border border-line p-1">
        {[
          { key: "company", label: "Company & Billing" },
          { key: "policy", label: "Attendance & Leaves" },
          { key: "holidays", label: "Holiday Calendar" },
          { key: "rbac", label: "Role Permissions" },
          { key: "gateway", label: "Gateway & Audit Logs" },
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

      {/* TAB 1: Company & Billing */}
      {tab === "company" && (
        <div className="card-surface p-6 space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Company Name</label>
              <input
                type="text"
                value={settings.companyName}
                onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Tagline</label>
              <input
                type="text"
                value={settings.tagline}
                onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Official Email</label>
              <input
                type="email"
                value={settings.email}
                onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Phone / WhatsApp</label>
              <input
                type="text"
                value={settings.phone}
                onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink mb-1">Registered Office Address</label>
              <textarea
                rows={2}
                value={settings.address}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">GSTIN</label>
              <input
                type="text"
                value={settings.gstin}
                onChange={(e) => setSettings({ ...settings, gstin: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Invoice Prefix</label>
              <input
                type="text"
                value={settings.invoicePrefix}
                onChange={(e) => setSettings({ ...settings, invoicePrefix: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Bank Name</label>
              <input
                type="text"
                value={settings.bankName}
                onChange={(e) => setSettings({ ...settings, bankName: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Account Number</label>
              <input
                type="text"
                value={settings.bankAccountNumber}
                onChange={(e) => setSettings({ ...settings, bankAccountNumber: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">IFSC Code</label>
              <input
                type="text"
                value={settings.bankIfsc}
                onChange={(e) => setSettings({ ...settings, bankIfsc: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">UPI ID</label>
              <input
                type="text"
                value={settings.upiId}
                onChange={(e) => setSettings({ ...settings, upiId: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                saveSettings({
                  companyName: settings.companyName,
                  tagline: settings.tagline,
                  email: settings.email,
                  phone: settings.phone,
                  address: settings.address,
                  gstin: settings.gstin,
                  invoicePrefix: settings.invoicePrefix,
                  bankName: settings.bankName,
                  bankAccountNumber: settings.bankAccountNumber,
                  bankIfsc: settings.bankIfsc,
                  upiId: settings.upiId,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 text-white px-5 py-2.5 text-xs font-semibold hover:bg-navy-800"
            >
              <Save className="h-4 w-4 text-gold-500" />
              Save Company Details
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: Attendance & Leave Policy */}
      {tab === "policy" && (
        <div className="card-surface p-6 space-y-5">
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Shift Start Time (IST)</label>
              <input
                type="time"
                value={settings.officeStartTime}
                onChange={(e) => setSettings({ ...settings, officeStartTime: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Shift End Time (IST)</label>
              <input
                type="time"
                value={settings.officeEndTime}
                onChange={(e) => setSettings({ ...settings, officeEndTime: e.target.value })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Grace Period (Minutes)</label>
              <input
                type="number"
                value={settings.gracePeriodMins}
                onChange={(e) => setSettings({ ...settings, gracePeriodMins: Number(e.target.value) })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Annual Casual Leave (CL)</label>
              <input
                type="number"
                value={settings.annualCL}
                onChange={(e) => setSettings({ ...settings, annualCL: Number(e.target.value) })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Annual Sick Leave (SL)</label>
              <input
                type="number"
                value={settings.annualSL}
                onChange={(e) => setSettings({ ...settings, annualSL: Number(e.target.value) })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Annual Earned Leave (EL)</label>
              <input
                type="number"
                value={settings.annualEL}
                onChange={(e) => setSettings({ ...settings, annualEL: Number(e.target.value) })}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs tabular-nums"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs font-medium text-ink">
            <input
              type="checkbox"
              checked={settings.alternateSaturdayOff}
              onChange={(e) => setSettings({ ...settings, alternateSaturdayOff: e.target.checked })}
              className="rounded"
            />
            Mark 2nd &amp; 4th Saturdays as official weekly offs (in addition to every Sunday)
          </label>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                saveSettings({
                  officeStartTime: settings.officeStartTime,
                  officeEndTime: settings.officeEndTime,
                  gracePeriodMins: settings.gracePeriodMins,
                  annualCL: settings.annualCL,
                  annualSL: settings.annualSL,
                  annualEL: settings.annualEL,
                  alternateSaturdayOff: settings.alternateSaturdayOff,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 text-white px-5 py-2.5 text-xs font-semibold hover:bg-navy-800"
            >
              <Save className="h-4 w-4 text-gold-500" />
              Save Attendance Policy
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: Holiday Calendar */}
      {tab === "holidays" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={addHoliday} className="lg:col-span-4 card-surface p-5 space-y-3.5 h-fit">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-navy-900" />
              <h2 className="text-sm font-bold text-navy-900">Add Official Holiday</h2>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Date</label>
              <input
                type="date"
                required
                value={newHoliday.dateKey}
                onChange={(e) => setNewHoliday((p) => ({ ...p, dateKey: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Holiday Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Sankranti Festival"
                value={newHoliday.name}
                onChange={(e) => setNewHoliday((p) => ({ ...p, name: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Type</label>
              <select
                value={newHoliday.type}
                onChange={(e) => setNewHoliday((p) => ({ ...p, type: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
              >
                <option value="NATIONAL">National Public Holiday</option>
                <option value="REGIONAL">Regional / Telangana</option>
                <option value="COMPANY">Company Holiday</option>
                <option value="OPTIONAL">Optional</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-navy-900 text-white py-2.5 text-xs font-semibold hover:bg-navy-800"
            >
              <Plus className="h-4 w-4 text-gold-500" />
              Add Holiday
            </button>
          </form>

          <div className="lg:col-span-8 card-surface overflow-hidden">
            <div className="px-5 py-4 border-b border-line">
              <h2 className="text-sm font-bold text-navy-900">Official Holidays ({holidays.length})</h2>
            </div>
            <div className="divide-y divide-line">
              {holidays.map((h) => (
                <div key={h.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-ink">{h.name}</p>
                    <p className="text-[11px] text-ink-muted tabular-nums">{formatDateKey(h.dateKey, { weekday: true })}</p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <StatusBadge status="HOLIDAY" label={h.type} />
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

      {/* TAB 4: Role Permissions Matrix */}
      {tab === "rbac" && (
        <div className="card-surface overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-line">
            <div>
              <h2 className="text-sm font-bold text-navy-900">Dynamic Role Permissions Matrix</h2>
              <p className="text-xs text-ink-muted">System Admin always holds full privileges. Changes immediately govern APIs and navigation.</p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={saveMatrix}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold hover:bg-navy-800 self-start"
            >
              <Save className="h-3.5 w-3.5 text-gold-500" />
              Save Permissions
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                  <th className="py-3 px-5">Permission</th>
                  <th className="py-3 px-3 text-center">Founder</th>
                  <th className="py-3 px-3 text-center">Manager</th>
                  <th className="py-3 px-5 text-center">Employee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {defs.map((d) => (
                  <tr key={d.key} className="hover:bg-canvas/40">
                    <td className="py-3 px-5">
                      <p className="font-semibold text-ink">{d.label}</p>
                      <p className="text-[11px] text-ink-muted">{d.group} &middot; {d.description}</p>
                    </td>
                    {(["FOUNDER", "MANAGER", "EMPLOYEE"] as const).map((role) => (
                      <td key={role} className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(matrix[role]?.[d.key])}
                          onChange={() => togglePermission(role, d.key)}
                          className="h-4 w-4 accent-navy-900 rounded cursor-pointer"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: WhatsApp Gateway & Security Audit Logs */}
      {tab === "gateway" && (
        <div className="space-y-6">
          <div className="card-surface p-5 space-y-4">
            <h2 className="text-sm font-bold text-navy-900">WhatsApp &amp; Email Gateway Configuration</h2>
            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-canvas border border-line p-3.5">
                <p className="font-semibold text-ink">Meta Cloud API</p>
                <p className="text-ink-muted mt-1">{envStatus.metaCloudConfigured ? "Configured via env" : "Missing env keys"}</p>
              </div>
              <div className="rounded-xl bg-canvas border border-line p-3.5">
                <p className="font-semibold text-ink">Twilio WhatsApp</p>
                <p className="text-ink-muted mt-1">{envStatus.twilioConfigured ? "Configured via env" : "Missing env keys"}</p>
              </div>
              <div className="rounded-xl bg-canvas border border-line p-3.5">
                <p className="font-semibold text-ink">SMTP OTP Mailer</p>
                <p className="text-ink-muted mt-1">{envStatus.smtpConfigured ? "Configured via env" : "Local preview mode"}</p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <select
                value={settings.whatsappProvider}
                onChange={(e) => setSettings({ ...settings, whatsappProvider: e.target.value as CompanySettings["whatsappProvider"] })}
                className="rounded-xl border border-line bg-white px-3 py-2 text-xs"
              >
                <option value="SIMULATION">Simulation Mode (Zero-key testing + wa.me)</option>
                <option value="META_CLOUD">Meta WhatsApp Cloud API</option>
                <option value="TWILIO">Twilio WhatsApp Business</option>
              </select>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveSettings({ whatsappProvider: settings.whatsappProvider })}
                className="rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold hover:bg-navy-800"
              >
                Save Provider
              </button>
            </div>
          </div>

          <div className="card-surface overflow-hidden">
            <div className="px-5 py-4 border-b border-line">
              <h2 className="text-sm font-bold text-navy-900">Security &amp; Audit Trail</h2>
            </div>
            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted sticky top-0">
                    <th className="py-2.5 px-5">Timestamp</th>
                    <th className="py-2.5 px-3">Actor</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">Entity</th>
                    <th className="py-2.5 px-5">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-xs">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-canvas/40">
                      <td className="py-2.5 px-5 tabular-nums whitespace-nowrap text-ink-muted">{formatDateTimeIST(log.createdAt)}</td>
                      <td className="py-2.5 px-3">
                        <span className="font-semibold text-ink">{log.actorName}</span>
                        <span className="text-[10px] text-ink-muted ml-1.5">{log.actorRole}</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-navy-900">{log.action}</td>
                      <td className="py-2.5 px-3 text-ink-muted">{log.entityType}</td>
                      <td className="py-2.5 px-5 font-mono text-[11px] text-ink-muted">{log.ipAddress || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
