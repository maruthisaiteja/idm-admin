"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
  MessageCircle,
  Play,
  Plus,
  Send,
  Trash2,
  Zap,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { EmptyState, Modal, PageSkeleton, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { diffDaysKey, formatDateKey, formatDateTimeIST, formatINR, getTodayISTKey } from "@/lib/time";

interface TemplateRow {
  id: string;
  name: string;
  category: string;
  body: string;
  variablesJson: string;
  isActive: boolean;
}

interface RuleRow {
  id: string;
  name: string;
  triggerType: "BEFORE_DUE" | "ON_DUE" | "AFTER_DUE" | "RENEWAL_UPCOMING";
  daysOffset: number;
  templateId: string;
  isActive: boolean;
  lastRunAt: string | null;
  template: { id: string; name: string; category: string };
}

interface InvoiceDue {
  id: string;
  invoiceNumber: string;
  dueDate: string;
  balanceDue: number;
  status: string;
  client: { id: string; name: string; contactPerson: string | null; phone: string; whatsappNumber: string | null };
}

interface LogRow {
  id: string;
  recipientPhone: string;
  recipientName: string;
  messageBody: string;
  provider: string;
  status: string;
  sentAt: string;
  invoice?: { invoiceNumber: string } | null;
  rule?: { name: string } | null;
}

const VARIABLE_CHIPS = [
  "{{contact_person}}",
  "{{client_name}}",
  "{{invoice_number}}",
  "{{amount_due}}",
  "{{due_date}}",
  "{{days_overdue}}",
  "{{upi_id}}",
  "{{company_name}}",
  "{{company_phone}}",
];

export default function WhatsAppPage() {
  const { can } = useAuth();
  const toast = useToast();
  const canAutomate = can("whatsapp.automations");
  const canSend = can("whatsapp.send");

  const [tab, setTab] = useState<"queue" | "rules" | "templates" | "logs">("queue");
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [rules, setRules] = useState<RuleRow[]>([]);
  const [dueInvoices, setDueInvoices] = useState<InvoiceDue[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [chosenTemplateId, setChosenTemplateId] = useState("");
  const [sending, setSending] = useState(false);
  const [runningCycle, setRunningCycle] = useState(false);

  // Template Modal
  const [tplOpen, setTplOpen] = useState(false);
  const [tplForm, setTplForm] = useState({ name: "", category: "PAYMENT_REMINDER", body: "" });

  // Rule Modal
  const [ruleOpen, setRuleOpen] = useState(false);
  const [ruleForm, setRuleForm] = useState({
    name: "",
    triggerType: "BEFORE_DUE" as RuleRow["triggerType"],
    daysOffset: -3,
    templateId: "",
  });

  const load = useCallback(async () => {
    try {
      const [tRes, rRes, iRes, lRes] = await Promise.all([
        fetch("/api/whatsapp/templates", { cache: "no-store" }),
        fetch("/api/whatsapp/rules", { cache: "no-store" }),
        fetch("/api/invoices", { cache: "no-store" }),
        fetch("/api/whatsapp/logs", { cache: "no-store" }),
      ]);
      if (tRes.ok) {
        const td = await tRes.json();
        const list: TemplateRow[] = td.templates || [];
        setTemplates(list);
        const preferred =
          list.find((t) => t.category === "PAYMENT_REMINDER") ||
          list.find((t) => t.category === "OVERDUE_ALERT") ||
          list[0];
        if (!chosenTemplateId && preferred) setChosenTemplateId(preferred.id);
        if (!ruleForm.templateId && preferred) setRuleForm((p) => ({ ...p, templateId: preferred.id }));
      }
      if (rRes.ok) setRules((await rRes.json()).rules || []);
      if (iRes.ok) {
        const idata = await iRes.json();
        setDueInvoices(
          (idata.invoices || []).filter((i: InvoiceDue) => ["SENT", "PARTIAL", "OVERDUE"].includes(i.status) && i.balanceDue > 0)
        );
      }
      if (lRes.ok) setLogs((await lRes.json()).logs || []);
    } finally {
      setLoading(false);
    }
  }, [chosenTemplateId, ruleForm.templateId]);

  useEffect(() => {
    load();
  }, [load]);

  const previewInvoice = dueInvoices.find((i) => selectedIds.includes(i.id)) || dueInvoices[0] || null;
  const previewTemplate = templates.find((t) => t.id === chosenTemplateId) || templates[0] || null;

  const previewText = useMemo(() => {
    if (!previewTemplate) return "";
    if (!previewInvoice) return previewTemplate.body;
    const today = getTodayISTKey();
    const overdueDays = Math.max(0, diffDaysKey(previewInvoice.dueDate, today));
    return previewTemplate.body
      .replace(/\{\{\s*contact_person\s*\}\}/gi, previewInvoice.client.contactPerson || previewInvoice.client.name)
      .replace(/\{\{\s*client_name\s*\}\}/gi, previewInvoice.client.name)
      .replace(/\{\{\s*invoice_number\s*\}\}/gi, previewInvoice.invoiceNumber)
      .replace(/\{\{\s*amount_due\s*\}\}/gi, formatINR(previewInvoice.balanceDue))
      .replace(/\{\{\s*total_amount\s*\}\}/gi, formatINR(previewInvoice.balanceDue))
      .replace(/\{\{\s*due_date\s*\}\}/gi, formatDateKey(previewInvoice.dueDate))
      .replace(/\{\{\s*days_overdue\s*\}\}/gi, String(overdueDays))
      .replace(/\{\{\s*upi_id\s*\}\}/gi, "idmsmarttech@hdfcbank")
      .replace(/\{\{\s*company_name\s*\}\}/gi, "IDM Smart Tech")
      .replace(/\{\{\s*company_phone\s*\}\}/gi, "+91 8519837818")
      .replace(/\{\{\s*bank_details\s*\}\}/gi, "HDFC Bank A/c 50200074829104 (IFSC: HDFC0001842)");
  }, [previewTemplate, previewInvoice]);

  const waMePreviewUrl = useMemo(() => {
    if (!previewInvoice || !previewText) return "#";
    const digits = (previewInvoice.client.whatsappNumber || previewInvoice.client.phone).replace(/\D/g, "");
    const phone = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${phone}?text=${encodeURIComponent(previewText)}`;
  }, [previewInvoice, previewText]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkSend = async () => {
    if (selectedIds.length === 0) return toast.error("Select at least one invoice to remind.");
    setSending(true);
    try {
      const res = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceIds: selectedIds, templateId: chosenTemplateId || undefined }),
      });
      const json = await res.json();
      if (!res.ok) return toast.error("Dispatch failed", json.error);
      toast.success(`Dispatched ${json.count} reminder(s)`, "Recorded in delivery logs.");
      setSelectedIds([]);
      load();
    } finally {
      setSending(false);
    }
  };

  const handleRunCycle = async () => {
    setRunningCycle(true);
    try {
      const res = await fetch("/api/cron/whatsapp-reminders", { method: "POST" });
      const json = await res.json();
      if (!res.ok) return toast.error("Cycle failed", json.error);
      toast.success(
        `Automation cycle complete`,
        `Dispatched: ${json.dispatched} · Skipped (already sent today): ${json.skipped}`
      );
      load();
    } finally {
      setRunningCycle(false);
    }
  };

  const toggleRule = async (rule: RuleRow) => {
    const res = await fetch(`/api/whatsapp/rules/${rule.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !rule.isActive }),
    });
    if (res.ok) {
      toast.success(rule.isActive ? "Rule paused" : "Rule activated");
      load();
    }
  };

  const deleteRule = async (id: string) => {
    const res = await fetch(`/api/whatsapp/rules/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Rule deleted");
      load();
    }
  };

  const createTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/whatsapp/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(tplForm),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Failed to create template", json.error);
    toast.success("Template saved");
    setTplOpen(false);
    setTplForm({ name: "", category: "PAYMENT_REMINDER", body: "" });
    load();
  };

  const createRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/whatsapp/rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...ruleForm, daysOffset: Number(ruleForm.daysOffset) }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Failed to create rule", json.error);
    toast.success("Automation rule created");
    setRuleOpen(false);
    setRuleForm((p) => ({ ...p, name: "" }));
    load();
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">WhatsApp Automations</h1>
          <p className="text-sm text-ink-muted mt-1">
            Automated payment reminders, overdue escalations, reusable templates, and delivery logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canAutomate && (
            <button
              type="button"
              disabled={runningCycle}
              onClick={handleRunCycle}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-4 py-2 text-xs font-semibold text-white transition-transform active:scale-[0.96] disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5 text-gold-500" />
              {runningCycle ? "Running..." : "Run Automation Cycle"}
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap rounded-xl bg-white border border-line p-1">
        {[
          { key: "queue", label: `Reminder Queue (${dueInvoices.length})` },
          { key: "rules", label: `Automation Rules (${rules.length})` },
          { key: "templates", label: `Templates (${templates.length})` },
          { key: "logs", label: `Delivery Logs (${logs.length})` },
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

      {/* TAB 1: Quick & Bulk Reminder Queue */}
      {tab === "queue" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 card-surface overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-line">
              <h2 className="text-sm font-bold text-navy-900">Unpaid &amp; Overdue Invoices</h2>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(selectedIds.length === dueInvoices.length ? [] : dueInvoices.map((i) => i.id))
                }
                className="text-xs font-semibold text-navy-700 hover:underline"
              >
                {selectedIds.length === dueInvoices.length && dueInvoices.length > 0 ? "Clear all" : "Select all"}
              </button>
            </div>
            {dueInvoices.length === 0 ? (
              <EmptyState icon={<MessageCircle className="h-5 w-5" />} title="All invoices paid" description="There are zero pending or overdue client reminders right now." />
            ) : (
              <div className="divide-y divide-line">
                {dueInvoices.map((inv) => {
                  const checked = selectedIds.includes(inv.id);
                  return (
                    <label
                      key={inv.id}
                      className={`flex items-center justify-between gap-3 px-5 py-3.5 cursor-pointer transition-colors ${
                        checked ? "bg-navy-50/60" : "hover:bg-canvas/50"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(inv.id)}
                          className="rounded"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-navy-900 truncate">{inv.client.name}</p>
                          <p className="text-[11px] text-ink-muted font-mono">
                            {inv.invoiceNumber} &middot; Due {formatDateKey(inv.dueDate)}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 flex items-center gap-2.5">
                        <div>
                          <p className="text-xs font-bold text-ink tabular-nums">{formatINR(inv.balanceDue)}</p>
                          <StatusBadge status={inv.status} />
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live WhatsApp Chat Bubble Preview */}
          <div className="lg:col-span-5 space-y-4">
            <div className="card-surface p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Message Template</label>
                <select
                  value={chosenTemplateId}
                  onChange={(e) => setChosenTemplateId(e.target.value)}
                  className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>

              <div className="rounded-2xl bg-[#efeae2] border border-line p-4">
                <p className="text-[10px] font-semibold text-slate-600 mb-2">
                  Preview for {previewInvoice?.client.name || "Client"}
                </p>
                <div className="rounded-2xl rounded-tl-sm bg-white p-3.5 text-xs text-ink whitespace-pre-wrap leading-relaxed shadow-xs">
                  {previewText || "Select a template to preview."}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                {canSend && (
                  <button
                    type="button"
                    disabled={sending || selectedIds.length === 0}
                    onClick={handleBulkSend}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 px-4 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {sending ? "Sending..." : `Send to Selected (${selectedIds.length})`}
                  </button>
                )}
                {previewInvoice && (
                  <a
                    href={waMePreviewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-white hover:bg-canvas text-ink text-xs font-semibold py-2.5 px-3.5"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open wa.me
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Automation Rules */}
      {tab === "rules" && (
        <div className="space-y-4">
          {canAutomate && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setRuleOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4 text-gold-500" />
                Add Rule
              </button>
            </div>
          )}
          <div className="grid md:grid-cols-2 gap-4">
            {rules.map((r) => (
              <div key={r.id} className="card-surface p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Zap className={`h-4 w-4 ${r.isActive ? "text-gold-ink" : "text-slate-400"}`} />
                      <h3 className="text-sm font-bold text-navy-900">{r.name}</h3>
                    </div>
                    <p className="text-xs text-ink-muted mt-1">
                      Trigger: <strong>{r.triggerType.replace("_", " ")}</strong> ({r.daysOffset} day offset)
                    </p>
                    <p className="text-xs text-ink-muted mt-0.5">Template: {r.template?.name}</p>
                  </div>
                  <StatusBadge status={r.isActive ? "ACTIVE" : "PAUSED"} />
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-line text-[11px] text-ink-muted">
                  <span>Last run: {r.lastRunAt ? formatDateTimeIST(r.lastRunAt) : "Never"}</span>
                  {canAutomate && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleRule(r)}
                        className="font-semibold text-navy-700 hover:underline"
                      >
                        {r.isActive ? "Pause" : "Enable"}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteRule(r.id)}
                        className="text-slate-400 hover:text-rose-600"
                        aria-label="Delete rule"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Templates */}
      {tab === "templates" && (
        <div className="space-y-4">
          {canAutomate && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setTplOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4 text-gold-500" />
                New Template
              </button>
            </div>
          )}
          <div className="grid md:grid-cols-2 gap-4">
            {templates.map((t) => (
              <div key={t.id} className="card-surface p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-navy-900">{t.name}</h3>
                  <StatusBadge status="SENT" label={t.category.replace("_", " ")} />
                </div>
                <p className="text-xs text-ink-muted whitespace-pre-wrap bg-canvas rounded-xl p-3 border border-line leading-relaxed">
                  {t.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Delivery Logs */}
      {tab === "logs" && (
        <div className="card-surface overflow-hidden">
          {logs.length === 0 ? (
            <EmptyState icon={<MessageCircle className="h-5 w-5" />} title="No messages sent yet" description="Run the automation cycle or dispatch a reminder to populate delivery history." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                    <th className="py-3 px-5">Sent At (IST)</th>
                    <th className="py-3 px-3">Recipient</th>
                    <th className="py-3 px-3">Invoice / Rule</th>
                    <th className="py-3 px-3">Provider</th>
                    <th className="py-3 px-5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-xs">
                  {logs.map((l) => (
                    <tr key={l.id} className="hover:bg-canvas/50">
                      <td className="py-3 px-5 tabular-nums whitespace-nowrap text-ink-muted">{formatDateTimeIST(l.sentAt)}</td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-ink">{l.recipientName}</p>
                        <p className="text-[11px] font-mono text-ink-muted">{l.recipientPhone}</p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-mono text-navy-900">{l.invoice?.invoiceNumber || "—"}</p>
                        <p className="text-[11px] text-ink-muted">{l.rule?.name || "Manual send"}</p>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-ink-muted">{l.provider}</td>
                      <td className="py-3 px-5"><StatusBadge status={l.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* New Template Modal */}
      <Modal open={tplOpen} onClose={() => setTplOpen(false)} title="Create WhatsApp Template">
        <form onSubmit={createTemplate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Template Name</label>
              <input
                type="text"
                required
                value={tplForm.name}
                onChange={(e) => setTplForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Category</label>
              <select
                value={tplForm.category}
                onChange={(e) => setTplForm((p) => ({ ...p, category: e.target.value }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
              >
                <option value="PAYMENT_REMINDER">Payment Reminder</option>
                <option value="OVERDUE_ALERT">Overdue Alert</option>
                <option value="RENEWAL">Renewal</option>
                <option value="RECEIPT">Receipt</option>
                <option value="GENERAL">General</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1.5">Insert Variable</label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {VARIABLE_CHIPS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setTplForm((p) => ({ ...p, body: `${p.body}${p.body ? " " : ""}${v}` }))}
                  className="rounded-md bg-canvas border border-line hover:border-navy-900 px-2 py-0.5 text-[10px] font-mono text-navy-900"
                >
                  {v}
                </button>
              ))}
            </div>
            <textarea
              required
              minLength={10}
              rows={5}
              value={tplForm.body}
              onChange={(e) => setTplForm((p) => ({ ...p, body: e.target.value }))}
              placeholder="Write your WhatsApp message using variable placeholders..."
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTplOpen(false)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">Cancel</button>
            <button type="submit" className="rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold">Save Template</button>
          </div>
        </form>
      </Modal>

      {/* New Rule Modal */}
      <Modal open={ruleOpen} onClose={() => setRuleOpen(false)} title="Create Automation Rule" maxWidth="max-w-md">
        <form onSubmit={createRule} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Rule Name</label>
            <input
              type="text"
              required
              placeholder="e.g. 5 Days Before Due"
              value={ruleForm.name}
              onChange={(e) => setRuleForm((p) => ({ ...p, name: e.target.value }))}
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Trigger</label>
              <select
                value={ruleForm.triggerType}
                onChange={(e) => setRuleForm((p) => ({ ...p, triggerType: e.target.value as RuleRow["triggerType"] }))}
                className="w-full rounded-xl border border-line bg-white px-2.5 py-2 text-xs"
              >
                <option value="BEFORE_DUE">Before Due Date</option>
                <option value="ON_DUE">On Due Date</option>
                <option value="AFTER_DUE">After Due Date</option>
                <option value="RENEWAL_UPCOMING">Upcoming Renewal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Days Offset</label>
              <input
                type="number"
                value={ruleForm.daysOffset}
                onChange={(e) => setRuleForm((p) => ({ ...p, daysOffset: Number(e.target.value) }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Template</label>
            <select
              required
              value={ruleForm.templateId}
              onChange={(e) => setRuleForm((p) => ({ ...p, templateId: e.target.value }))}
              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRuleOpen(false)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">Cancel</button>
            <button type="submit" className="rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold">Create Rule</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
