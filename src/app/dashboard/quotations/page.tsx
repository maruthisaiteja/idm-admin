"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRightLeft,
  FileSpreadsheet,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Trash2,
} from "lucide-react";
import { EmptyState, Modal, PageSkeleton, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { addDaysToKey, formatDateKey, formatINR, getTodayISTKey } from "@/lib/time";
import { safeJsonParse } from "@/lib/utils";

interface TemplateItem {
  serviceName: string;
  deliverables: string;
  quantity: number;
  unitPrice: number;
}

interface QuotationTemplateRow {
  id: string;
  name: string;
  category: string;
  defaultTitle: string;
  itemsJson: string;
  scopeNotes: string | null;
  termsAndConditions: string | null;
}

interface QuotationRow {
  id: string;
  quoteNumber: string;
  prospectName: string;
  prospectPhone: string | null;
  title: string;
  issueDate: string;
  validUntil: string;
  subtotal: number;
  discount: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  status: string;
  convertedInvoiceId: string | null;
  items: TemplateItem[];
}

interface ClientOpt {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  location: string | null;
}

export default function QuotationsPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"quotes" | "templates">("quotes");
  const [quotations, setQuotations] = useState<QuotationRow[]>([]);
  const [templates, setTemplates] = useState<QuotationTemplateRow[]>([]);
  const [clients, setClients] = useState<ClientOpt[]>([]);
  const [summary, setSummary] = useState({ totalCount: 0, totalValue: 0, wonCount: 0, wonValue: 0, conversionRate: 0 });
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  // Create Quotation Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    clientId: "",
    prospectName: "",
    prospectPhone: "",
    prospectEmail: "",
    prospectLocation: "Hyderabad",
    title: "Monthly Digital Growth Proposal",
    issueDate: getTodayISTKey(),
    validUntil: addDaysToKey(getTodayISTKey(), 15),
    gstRate: 0,
    discount: 0,
    status: "SENT" as "DRAFT" | "SENT",
    scopeNotes: "",
    termsAndConditions: "1. Valid for 15 days from date of issue.\n2. Work commences upon confirmation.",
    items: [{ serviceName: "Search Engine Optimization (SEO)", deliverables: "On-page SEO, GMB optimization, monthly report", quantity: 1, unitPrice: 6999 }] as TemplateItem[],
  });

  // Create Template Modal
  const [tplOpen, setTplOpen] = useState(false);
  const [tplForm, setTplForm] = useState({
    name: "",
    category: "SEO",
    defaultTitle: "",
    scopeNotes: "",
    termsAndConditions: "1. Monthly billing in advance.\n2. Valid for 15 days.",
    items: [{ serviceName: "", deliverables: "", quantity: 1, unitPrice: 5000 }] as TemplateItem[],
  });

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (search.trim()) qs.set("search", search.trim());
      const [qRes, tRes, cRes] = await Promise.all([
        fetch(`/api/quotations?${qs.toString()}`, { cache: "no-store" }),
        fetch("/api/quotations/templates", { cache: "no-store" }),
        fetch("/api/clients", { cache: "no-store" }),
      ]);
      if (qRes.ok) {
        const d = await qRes.json();
        setQuotations(d.quotations || []);
        setSummary(d.summary);
        setCanManage(Boolean(d.canManage));
      }
      if (tRes.ok) setTemplates((await tRes.json()).templates || []);
      if (cRes.ok) setClients((await cRes.json()).clients || []);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    load();
  }, [load]);

  const applyTemplate = (tplId: string) => {
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    const parsedItems = safeJsonParse<TemplateItem[]>(tpl.itemsJson, []);
    setForm((p) => ({
      ...p,
      title: tpl.defaultTitle,
      scopeNotes: tpl.scopeNotes || "",
      termsAndConditions: tpl.termsAndConditions || p.termsAndConditions,
      items: parsedItems.length > 0 ? parsedItems : p.items,
    }));
    toast.info("Template loaded", tpl.name);
  };

  const totals = useMemo(() => {
    const subtotal = form.items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0);
    const taxable = Math.max(0, subtotal - Number(form.discount || 0));
    const gstAmount = Math.round(taxable * (Number(form.gstRate) / 100));
    return { subtotal, gstAmount, grandTotal: Math.round(taxable + gstAmount) };
  }, [form.items, form.discount, form.gstRate]);

  const handleCreateQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/quotations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        clientId: form.clientId || null,
        prospectEmail: form.prospectEmail || null,
        discount: Number(form.discount || 0),
        gstRate: Number(form.gstRate),
        items: form.items.map((it) => ({
          ...it,
          quantity: Number(it.quantity),
          unitPrice: Number(it.unitPrice),
        })),
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Failed to create quotation", json.error);
    toast.success("Quotation created", `${json.quotation.quoteNumber} ready to share or print.`);
    setCreateOpen(false);
    load();
  };

  const handleStatusChange = async (id: string, status: string) => {
    const res = await fetch(`/api/quotations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast.success(`Marked ${status}`);
      load();
    }
  };

  const handleConvert = async (q: QuotationRow) => {
    const res = await fetch(`/api/quotations/${q.id}/convert`, { method: "POST" });
    const json = await res.json();
    if (!res.ok) return toast.error("Conversion failed", json.error);
    toast.success("Converted to Invoice!", json.message);
    load();
  };

  const handleWhatsAppShare = (q: QuotationRow) => {
    const msg = `Hello ${q.prospectName}, here is your quotation *${q.quoteNumber}* from IDM Smart Tech for *${q.title}*.\n\nTotal Value: *${formatINR(q.totalAmount)}*\nValid Until: *${formatDateKey(q.validUntil)}*\n\nLet us know if you'd like to confirm or discuss any line item!`;
    const digits = (q.prospectPhone || "").replace(/\D/g, "");
    const phone = digits.length === 10 ? `91${digits}` : digits;
    const url = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank", "noreferrer");
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/quotations/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...tplForm,
        items: tplForm.items.map((it) => ({ ...it, quantity: Number(it.quantity), unitPrice: Number(it.unitPrice) })),
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Failed to save template", json.error);
    toast.success("Quotation template saved");
    setTplOpen(false);
    setTplForm({ name: "", category: "SEO", defaultTitle: "", scopeNotes: "", termsAndConditions: "1. Monthly billing in advance.", items: [{ serviceName: "", deliverables: "", quantity: 1, unitPrice: 5000 }] });
    load();
  };

  const deleteTemplate = async (id: string) => {
    const res = await fetch(`/api/quotations/templates/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Template deleted");
      load();
    }
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">Quotations &amp; Proposals</h1>
          <p className="text-sm text-ink-muted mt-1">
            Build client proposals from reusable IDM templates, share on WhatsApp, print PDFs, and convert directly into invoices.
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTplOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white hover:bg-canvas px-3.5 py-2 text-xs font-semibold text-ink"
            >
              <Plus className="h-4 w-4 text-navy-700" />
              New Template
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-4 py-2 text-xs font-semibold text-white transition-transform active:scale-[0.96]"
            >
              <Plus className="h-4 w-4 text-gold-500" />
              Create Quotation
            </button>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Total Quotations</p>
          <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{summary.totalCount}</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Quoted Pipeline Value</p>
          <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{formatINR(summary.totalValue)}</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Accepted / Converted</p>
          <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-1.5">{formatINR(summary.wonValue)}</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Conversion Rate</p>
          <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{summary.conversionRate}%</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-xl bg-white border border-line p-1">
        <button
          type="button"
          onClick={() => setTab("quotes")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            tab === "quotes" ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
          }`}
        >
          Quotations ({quotations.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("templates")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            tab === "templates" ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
          }`}
        >
          Package Templates ({templates.length})
        </button>
      </div>

      {/* TAB 1: All Quotations */}
      {tab === "quotes" && (
        <div className="space-y-4">
          <div className="card-surface p-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search quote number, client, or title..."
                className="w-full rounded-xl border border-line bg-white pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {["ALL", "DRAFT", "SENT", "ACCEPTED", "CONVERTED", "REJECTED"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    statusFilter === st ? "bg-navy-900 text-white" : "bg-canvas text-ink-muted hover:text-ink"
                  }`}
                >
                  {st === "ALL" ? "All" : st.charAt(0) + st.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="card-surface overflow-hidden">
            {quotations.length === 0 ? (
              <EmptyState
                icon={<FileSpreadsheet className="h-5 w-5" />}
                title="No quotations created yet"
                description="Use your ready IDM Smart Tech templates to generate a professional client proposal in seconds."
                action={
                  canManage && (
                    <button
                      type="button"
                      onClick={() => setCreateOpen(true)}
                      className="rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold"
                    >
                      Create First Quotation
                    </button>
                  )
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                      <th className="py-3 px-5">Quote #</th>
                      <th className="py-3 px-3">Client / Prospect</th>
                      <th className="py-3 px-3">Valid Until</th>
                      <th className="py-3 px-3 text-right">Amount</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {quotations.map((q) => (
                      <tr key={q.id} className="hover:bg-canvas/50">
                        <td className="py-3.5 px-5 font-mono font-semibold text-navy-900 whitespace-nowrap">
                          {q.quoteNumber}
                          <span className="block font-sans font-normal text-[11px] text-ink-muted">{q.title}</span>
                        </td>
                        <td className="py-3.5 px-3">
                          <p className="font-semibold text-ink">{q.prospectName}</p>
                          <p className="text-[11px] text-ink-muted tabular-nums">{q.prospectPhone || "—"}</p>
                        </td>
                        <td className="py-3.5 px-3 tabular-nums text-ink-muted whitespace-nowrap">{formatDateKey(q.validUntil)}</td>
                        <td className="py-3.5 px-3 text-right font-bold tabular-nums text-navy-900 whitespace-nowrap">
                          {formatINR(q.totalAmount)}
                        </td>
                        <td className="py-3.5 px-3">
                          {canManage && q.status !== "CONVERTED" ? (
                            <select
                              value={q.status}
                              onChange={(e) => handleStatusChange(q.id, e.target.value)}
                              className="rounded-lg border border-line bg-white px-2 py-1 text-[11px] font-semibold"
                            >
                              <option value="DRAFT">Draft</option>
                              <option value="SENT">Sent</option>
                              <option value="ACCEPTED">Accepted</option>
                              <option value="REJECTED">Rejected</option>
                            </select>
                          ) : (
                            <StatusBadge status={q.status} />
                          )}
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="flex items-center justify-end gap-1.5">
                            {canManage && q.status !== "CONVERTED" && (
                              <button
                                type="button"
                                onClick={() => handleConvert(q)}
                                title="Convert directly to Invoice"
                                className="inline-flex items-center gap-1 rounded-lg bg-navy-50 hover:bg-navy-100 border border-navy-100 px-2.5 py-1 text-[11px] font-semibold text-navy-900 whitespace-nowrap"
                              >
                                <ArrowRightLeft className="h-3 w-3" />
                                To Invoice
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleWhatsAppShare(q)}
                              title="Share on WhatsApp"
                              className="rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 p-1.5 text-emerald-800"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </button>
                            <a
                              href={`/dashboard/quotations/${q.id}/print`}
                              target="_blank"
                              rel="noreferrer"
                              title="Print / Save PDF Proposal"
                              className="rounded-lg border border-line bg-white hover:bg-canvas p-1.5 text-ink-muted hover:text-ink"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Reusable Package Templates */}
      {tab === "templates" && (
        <div className="grid md:grid-cols-2 gap-4">
          {templates.map((tpl) => {
            const items = safeJsonParse<TemplateItem[]>(tpl.itemsJson, []);
            const pkgTotal = items.reduce((s, it) => s + it.quantity * it.unitPrice, 0);
            return (
              <div key={tpl.id} className="card-surface p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-navy-900">{tpl.name}</h3>
                      <p className="text-xs text-ink-muted mt-0.5">{tpl.defaultTitle}</p>
                    </div>
                    <span className="font-bold text-sm text-navy-900 tabular-nums shrink-0">{formatINR(pkgTotal)}</span>
                  </div>
                  <div className="rounded-xl bg-canvas border border-line p-3 space-y-1.5 text-xs">
                    {items.map((it, i) => (
                      <div key={i}>
                        <div className="flex justify-between font-semibold text-ink">
                          <span>{it.serviceName}</span>
                          <span className="tabular-nums">{formatINR(it.unitPrice)}</span>
                        </div>
                        {it.deliverables && <p className="text-[11px] text-ink-muted mt-0.5 leading-relaxed">{it.deliverables}</p>}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-line">
                  <StatusBadge status="SENT" label={tpl.category} />
                  {canManage && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          applyTemplate(tpl.id);
                          setCreateOpen(true);
                        }}
                        className="rounded-lg bg-navy-900 text-white px-3 py-1.5 text-[11px] font-semibold hover:bg-navy-800"
                      >
                        Use Template
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteTemplate(tpl.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                        aria-label="Delete template"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Quotation Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Client Quotation"
        description="Load a ready template or build a custom proposal with optional GST."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateQuote} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3 rounded-xl bg-navy-50/60 border border-navy-100 p-3.5">
            <div>
              <label className="block text-[11px] font-semibold text-navy-900 mb-1">Load Package Template</label>
              <select
                defaultValue=""
                onChange={(e) => applyTemplate(e.target.value)}
                className="w-full rounded-lg border border-line bg-white px-2.5 py-2 text-xs"
              >
                <option value="">Choose a template...</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-navy-900 mb-1">Link Existing Client (Optional)</label>
              <select
                value={form.clientId}
                onChange={(e) => {
                  const cid = e.target.value;
                  const cli = clients.find((c) => c.id === cid);
                  setForm((p) => ({
                    ...p,
                    clientId: cid,
                    prospectName: cli ? cli.name : p.prospectName,
                    prospectPhone: cli ? (cli.phone === "Pending" ? "" : cli.phone) : p.prospectPhone,
                    prospectEmail: cli?.email || "",
                    prospectLocation: cli?.location || p.prospectLocation,
                  }));
                }}
                className="w-full rounded-lg border border-line bg-white px-2.5 py-2 text-xs"
              >
                <option value="">New prospect...</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Client / Prospect Name</label>
              <input
                type="text"
                required
                value={form.prospectName}
                onChange={(e) => setForm((p) => ({ ...p, prospectName: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">WhatsApp / Phone</label>
              <input
                type="text"
                value={form.prospectPhone}
                onChange={(e) => setForm((p) => ({ ...p, prospectPhone: e.target.value }))}
                placeholder="98480 XXXXX"
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Proposal Title</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>

          <div className="grid sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Issue Date</label>
              <input type="date" required value={form.issueDate} onChange={(e) => setForm((p) => ({ ...p, issueDate: e.target.value }))} className="w-full rounded-xl border border-line px-2.5 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Valid Until</label>
              <input type="date" required value={form.validUntil} onChange={(e) => setForm((p) => ({ ...p, validUntil: e.target.value }))} className="w-full rounded-xl border border-line px-2.5 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">GST</label>
              <select value={form.gstRate} onChange={(e) => setForm((p) => ({ ...p, gstRate: Number(e.target.value) }))} className="w-full rounded-xl border border-line bg-white px-2.5 py-2 text-xs">
                <option value={0}>0% (Non-GST)</option>
                <option value={5}>5% GST</option>
                <option value={12}>12% GST</option>
                <option value={18}>18% GST</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Discount (₹)</label>
              <input type="number" min="0" value={form.discount} onChange={(e) => setForm((p) => ({ ...p, discount: Number(e.target.value) }))} className="w-full rounded-xl border border-line px-2.5 py-2 text-xs tabular-nums" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-ink">Services &amp; Deliverables</label>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, items: [...p.items, { serviceName: "", deliverables: "", quantity: 1, unitPrice: 0 }] }))}
                className="text-xs font-semibold text-navy-700 hover:underline"
              >
                + Add line
              </button>
            </div>
            {form.items.map((it, idx) => (
              <div key={idx} className="rounded-xl border border-line p-3 space-y-2 bg-canvas/40">
                <div className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    required
                    placeholder="Service name"
                    value={it.serviceName}
                    onChange={(e) => {
                      const c = [...form.items];
                      c[idx] = { ...c[idx], serviceName: e.target.value };
                      setForm((p) => ({ ...p, items: c }));
                    }}
                    className="col-span-6 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min="1"
                    required
                    value={it.quantity}
                    onChange={(e) => {
                      const c = [...form.items];
                      c[idx] = { ...c[idx], quantity: Number(e.target.value) };
                      setForm((p) => ({ ...p, items: c }));
                    }}
                    className="col-span-2 rounded-lg border border-line bg-white px-2 py-1.5 text-xs tabular-nums"
                  />
                  <input
                    type="number"
                    min="0"
                    required
                    value={it.unitPrice}
                    onChange={(e) => {
                      const c = [...form.items];
                      c[idx] = { ...c[idx], unitPrice: Number(e.target.value) };
                      setForm((p) => ({ ...p, items: c }));
                    }}
                    className="col-span-3 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={form.items.length === 1}
                    onClick={() => setForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))}
                    className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600 disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Deliverables summary (e.g. GMB optimization, 4 posts/mo, monthly report)"
                  value={it.deliverables}
                  onChange={(e) => {
                    const c = [...form.items];
                    c[idx] = { ...c[idx], deliverables: e.target.value };
                    setForm((p) => ({ ...p, items: c }));
                  }}
                  className="w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-canvas border border-line p-3.5 text-xs tabular-nums space-y-1">
            <div className="flex justify-between"><span className="text-ink-muted">Subtotal</span><span>{formatINR(totals.subtotal)}</span></div>
            {form.discount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>-{formatINR(form.discount)}</span></div>}
            {form.gstRate > 0 && <div className="flex justify-between"><span className="text-ink-muted">GST ({form.gstRate}%)</span><span>{formatINR(totals.gstAmount)}</span></div>}
            <div className="flex justify-between pt-2 border-t border-line font-bold text-sm text-navy-900"><span>Total Quoted</span><span>{formatINR(totals.grandTotal)}</span></div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">Cancel</button>
            <button type="submit" className="rounded-xl bg-navy-900 text-white px-5 py-2 text-xs font-semibold hover:bg-navy-800">Save Quotation</button>
          </div>
        </form>
      </Modal>

      {/* New Template Modal */}
      <Modal open={tplOpen} onClose={() => setTplOpen(false)} title="Create Quotation Template">
        <form onSubmit={handleCreateTemplate} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Template Name</label>
              <input type="text" required value={tplForm.name} onChange={(e) => setTplForm((p) => ({ ...p, name: e.target.value }))} className="w-full rounded-xl border border-line px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Category</label>
              <input type="text" required value={tplForm.category} onChange={(e) => setTplForm((p) => ({ ...p, category: e.target.value }))} className="w-full rounded-xl border border-line px-3 py-2 text-xs" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Default Proposal Title</label>
            <input type="text" required value={tplForm.defaultTitle} onChange={(e) => setTplForm((p) => ({ ...p, defaultTitle: e.target.value }))} className="w-full rounded-xl border border-line px-3 py-2 text-xs" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input type="text" required placeholder="Service name" value={tplForm.items[0].serviceName} onChange={(e) => setTplForm((p) => ({ ...p, items: [{ ...p.items[0], serviceName: e.target.value }] }))} className="col-span-2 rounded-xl border border-line px-3 py-2 text-xs" />
            <input type="number" min="0" required placeholder="Price" value={tplForm.items[0].unitPrice} onChange={(e) => setTplForm((p) => ({ ...p, items: [{ ...p.items[0], unitPrice: Number(e.target.value) }] }))} className="rounded-xl border border-line px-3 py-2 text-xs tabular-nums" />
          </div>
          <textarea rows={2} placeholder="Deliverables..." value={tplForm.items[0].deliverables} onChange={(e) => setTplForm((p) => ({ ...p, items: [{ ...p.items[0], deliverables: e.target.value }] }))} className="w-full rounded-xl border border-line px-3 py-2 text-xs" />
          <textarea rows={2} placeholder="Terms & conditions..." value={tplForm.termsAndConditions} onChange={(e) => setTplForm((p) => ({ ...p, termsAndConditions: e.target.value }))} className="w-full rounded-xl border border-line px-3 py-2 text-xs" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTplOpen(false)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">Cancel</button>
            <button type="submit" className="rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold">Save Template</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
