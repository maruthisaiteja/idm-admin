"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  FileText,
  IndianRupee,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Trash2,
} from "lucide-react";
import { EmptyState, Modal, PageSkeleton, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { addDaysToKey, formatDateKey, formatINR, getTodayISTKey } from "@/lib/time";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/types";

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  subtotal: number;
  discount: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  status: string;
  client: { id: string; clientCode: string; name: string; phone: string; whatsappNumber: string | null };
  payments: Array<{ id: string; amount: number; paymentDate: string; method: string; referenceNumber: string | null }>;
}

interface ClientOpt {
  id: string;
  name: string;
  monthlyRetainer: number;
}

export default function InvoicesPage() {
  const toast = useToast();
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [summary, setSummary] = useState({ totalBilled: 0, totalCollected: 0, totalPending: 0, overdueAmount: 0, overdueCount: 0 });
  const [clients, setClients] = useState<ClientOpt[]>([]);
  const [perms, setPerms] = useState({ canManage: false, canRecordPayment: false, canSendWhatsApp: false });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [monthFilter, setMonthFilter] = useState("ALL");
  const [serviceFilter, setServiceFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  // Create Invoice Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [markPaidNow, setMarkPaidNow] = useState(false);
  const [paidNowForm, setPaidNowForm] = useState({
    amount: "",
    method: "UPI" as PaymentMethod,
    referenceNumber: "",
  });
  const [newInv, setNewInv] = useState({
    clientId: "",
    issueDate: getTodayISTKey(),
    dueDate: addDaysToKey(getTodayISTKey(), 15),
    gstRate: 0,
    discount: 0,
    status: "SENT" as "DRAFT" | "SENT",
    notes: "Please quote the invoice number during UPI/NEFT settlement.",
    items: [{ description: "Digital Marketing Monthly Retainer", quantity: 1, unitPrice: 35000 }],
  });

  // Record Payment Modal
  const [payTarget, setPayTarget] = useState<InvoiceRow | null>(null);
  const [payForm, setPayForm] = useState({
    amount: "",
    paymentDate: getTodayISTKey(),
    method: "UPI" as PaymentMethod,
    referenceNumber: "",
    notes: "",
  });

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (monthFilter !== "ALL") qs.set("month", monthFilter);
      if (serviceFilter !== "ALL") qs.set("service", serviceFilter);
      if (search.trim()) qs.set("search", search.trim());
      const [invRes, cliRes] = await Promise.all([
        fetch(`/api/invoices?${qs.toString()}`, { cache: "no-store" }),
        fetch("/api/clients", { cache: "no-store" }),
      ]);
      if (invRes.ok) {
        const d = await invRes.json();
        setInvoices(d.invoices || []);
        setSummary(d.summary);
        setPerms({
          canManage: Boolean(d.canManage),
          canRecordPayment: Boolean(d.canRecordPayment),
          canSendWhatsApp: Boolean(d.canSendWhatsApp),
        });
      }
      if (cliRes.ok) {
        const cd = await cliRes.json();
        setClients((cd.clients || []).map((c: ClientOpt) => ({ id: c.id, name: c.name, monthlyRetainer: c.monthlyRetainer })));
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, monthFilter, serviceFilter, search]);

  useEffect(() => {
    load();
  }, [load]);

  const totals = useMemo(() => {
    const subtotal = newInv.items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0);
    const taxable = Math.max(0, subtotal - Number(newInv.discount || 0));
    const gstAmount = Math.round(taxable * (Number(newInv.gstRate) / 100));
    return { subtotal, gstAmount, grandTotal: Math.round(taxable + gstAmount) };
  }, [newInv.items, newInv.discount, newInv.gstRate]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/invoices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...newInv,
        discount: Number(newInv.discount || 0),
        gstRate: Number(newInv.gstRate),
        items: newInv.items.map((it) => ({
          description: it.description,
          quantity: Number(it.quantity),
          unitPrice: Number(it.unitPrice),
        })),
        ...(markPaidNow && Number(paidNowForm.amount || totals.grandTotal) > 0
          ? {
              paidNow: {
                amount: Number(paidNowForm.amount || totals.grandTotal),
                method: paidNowForm.method,
                paymentDate: newInv.issueDate,
                referenceNumber: paidNowForm.referenceNumber || undefined,
              },
            }
          : {}),
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Failed to create invoice", json.error);
    toast.success("Invoice issued", markPaidNow ? `${json.invoice.invoiceNumber} issued & payment receipt auto-created.` : `${json.invoice.invoiceNumber} created for ${formatINR(json.invoice.totalAmount)}`);
    setCreateOpen(false);
    setMarkPaidNow(false);
    setPaidNowForm({ amount: "", method: "UPI", referenceNumber: "" });
    load();
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const res = await fetch(`/api/invoices/${payTarget.id}/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payForm,
        amount: Number(payForm.amount),
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Payment failed", json.error);
    toast.success("Payment recorded", `Invoice is now ${json.invoice.status}.`);
    setPayTarget(null);
    load();
  };

  const sendReminder = async (inv: InvoiceRow) => {
    const res = await fetch("/api/whatsapp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceIds: [inv.id] }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Reminder failed", json.error);
    const waUrl = json.results?.[0]?.waMeUrl;
    toast.success("WhatsApp reminder logged", `${inv.invoiceNumber} dispatched (${json.results?.[0]?.log?.status}).`);
    if (waUrl && json.results?.[0]?.log?.status === "SIMULATED") {
      // Offer convenience by keeping log saved without auto-popups
    }
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">Invoices</h1>
          <p className="text-sm text-ink-muted mt-1">
            Client billing, due dates, print-ready invoices, and WhatsApp reminders. View all collections in{" "}
            <a href="/dashboard/payments" className="font-semibold text-navy-700 hover:underline">Payments</a>.
          </p>
        </div>
        {perms.canManage && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-4 py-2.5 text-xs font-semibold text-white self-start transition-transform active:scale-[0.96]"
          >
            <Plus className="h-4 w-4 text-gold-500" />
            Create Invoice
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Total Billed</p>
          <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{formatINR(summary.totalBilled)}</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Total Collected</p>
          <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-1.5">{formatINR(summary.totalCollected)}</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Pending Receivables</p>
          <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{formatINR(summary.totalPending)}</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Overdue ({summary.overdueCount})</p>
          <p className="text-2xl font-bold text-rose-700 tabular-nums mt-1.5">{formatINR(summary.overdueAmount)}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="card-surface p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice number or client..."
              className="w-full rounded-xl border border-line bg-white pl-9 pr-3 py-2 text-xs focus:border-navy-900 focus:outline-none"
            />
          </div>
          <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-medium">
            <option value="ALL">All Months</option>
            <option value="2026-11">Nov 2026</option>
            <option value="2026-12">Dec 2026</option>
            <option value="2027-01">Jan 2027</option>
          </select>
          <select value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)} className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-medium">
            <option value="ALL">All Services</option>
            <option value="seo">SEO</option>
            <option value="meta ads">Meta Ads</option>
            <option value="google ads">Google Ads</option>
            <option value="website">Website</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["ALL", "OVERDUE", "SENT", "PARTIAL", "PAID", "DRAFT"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === st ? "bg-navy-900 text-white" : "bg-canvas text-ink-muted hover:text-ink"
              }`}
            >
              {st === "ALL" ? "All" : st.charAt(0) + st.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Invoice Ledger */}
      <div className="card-surface overflow-hidden">
        {invoices.length === 0 ? (
          <EmptyState icon={<FileText className="h-5 w-5" />} title="No invoices match your filter" description="Create a new GST invoice or clear the status filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                  <th className="py-3 px-5">Invoice #</th>
                  <th className="py-3 px-3">Client</th>
                  <th className="py-3 px-3">Due Date</th>
                  <th className="py-3 px-3 text-right">Total</th>
                  <th className="py-3 px-3 text-right">Balance Due</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-canvas/50 transition-colors">
                    <td className="py-3.5 px-5 font-mono font-semibold text-navy-900 whitespace-nowrap">
                      {inv.invoiceNumber}
                      <span className="block font-sans font-normal text-[11px] text-ink-muted tabular-nums">
                        Issued {formatDateKey(inv.issueDate)}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 font-semibold text-ink">{inv.client.name}</td>
                    <td className="py-3.5 px-3 tabular-nums text-ink-muted whitespace-nowrap">{formatDateKey(inv.dueDate)}</td>
                    <td className="py-3.5 px-3 text-right tabular-nums text-ink whitespace-nowrap">{formatINR(inv.totalAmount)}</td>
                    <td className={`py-3.5 px-3 text-right font-bold tabular-nums whitespace-nowrap ${inv.status === "OVERDUE" ? "text-rose-700" : "text-navy-900"}`}>
                      {inv.balanceDue > 0 ? formatINR(inv.balanceDue) : "₹0"}
                    </td>
                    <td className="py-3.5 px-3"><StatusBadge status={inv.status} /></td>
                    <td className="py-3.5 px-5">
                      <div className="flex items-center justify-end gap-1.5">
                        {perms.canRecordPayment && inv.balanceDue > 0 && inv.status !== "CANCELLED" && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayTarget(inv);
                              setPayForm({
                                amount: String(inv.balanceDue),
                                paymentDate: getTodayISTKey(),
                                method: "UPI",
                                referenceNumber: "",
                                notes: "",
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-navy-50 hover:bg-navy-100 border border-navy-100 px-2.5 py-1 text-[11px] font-semibold text-navy-900 whitespace-nowrap"
                          >
                            <IndianRupee className="h-3 w-3" />
                            Pay
                          </button>
                        )}
                        {perms.canSendWhatsApp && inv.balanceDue > 0 && (
                          <button
                            type="button"
                            onClick={() => sendReminder(inv)}
                            title="Send WhatsApp reminder"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 p-1.5 text-emerald-800"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <a
                          href={`/dashboard/invoices/${inv.id}/print`}
                          target="_blank"
                          rel="noreferrer"
                          title="Print / Save PDF Invoice"
                          className="inline-flex items-center rounded-lg border border-line bg-white hover:bg-canvas p-1.5 text-ink-muted hover:text-ink"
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

      {/* Create Invoice Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create GST Tax Invoice"
        description="Auto-numbers using your company prefix and calculates GST automatically."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Client</label>
              <select
                required
                value={newInv.clientId}
                onChange={(e) => {
                  const cid = e.target.value;
                  const cli = clients.find((c) => c.id === cid);
                  setNewInv((p) => ({
                    ...p,
                    clientId: cid,
                    items: cli && cli.monthlyRetainer > 0
                      ? [{ description: "Digital Marketing Monthly Retainer", quantity: 1, unitPrice: cli.monthlyRetainer }]
                      : p.items,
                  }));
                }}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
              >
                <option value="">Select client...</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Initial Status</label>
              <select
                value={newInv.status}
                onChange={(e) => setNewInv((p) => ({ ...p, status: e.target.value as "DRAFT" | "SENT" }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
              >
                <option value="SENT">Issued / Sent</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Issue Date</label>
              <input
                type="date"
                required
                value={newInv.issueDate}
                onChange={(e) => setNewInv((p) => ({ ...p, issueDate: e.target.value }))}
                className="w-full rounded-xl border border-line px-2.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Due Date</label>
              <input
                type="date"
                required
                value={newInv.dueDate}
                onChange={(e) => setNewInv((p) => ({ ...p, dueDate: e.target.value }))}
                className="w-full rounded-xl border border-line px-2.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">GST Rate</label>
              <select
                value={newInv.gstRate}
                onChange={(e) => setNewInv((p) => ({ ...p, gstRate: Number(e.target.value) }))}
                className="w-full rounded-xl border border-line bg-white px-2.5 py-2 text-xs"
              >
                <option value={0}>0% (Non-GST)</option>
                <option value={5}>5% GST</option>
                <option value={12}>12% GST</option>
                <option value={18}>18% GST</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Discount (₹)</label>
              <input
                type="number"
                min="0"
                value={newInv.discount}
                onChange={(e) => setNewInv((p) => ({ ...p, discount: Number(e.target.value) }))}
                className="w-full rounded-xl border border-line px-2.5 py-2 text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-ink">Line Items</label>
              <button
                type="button"
                onClick={() => setNewInv((p) => ({ ...p, items: [...p.items, { description: "", quantity: 1, unitPrice: 0 }] }))}
                className="text-xs font-semibold text-navy-700 hover:underline"
              >
                + Add item
              </button>
            </div>
            {newInv.items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  required
                  placeholder="Service description"
                  value={it.description}
                  onChange={(e) => {
                    const copy = [...newInv.items];
                    copy[idx] = { ...copy[idx], description: e.target.value };
                    setNewInv((p) => ({ ...p, items: copy }));
                  }}
                  className="col-span-6 rounded-xl border border-line px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  min="1"
                  required
                  value={it.quantity}
                  onChange={(e) => {
                    const copy = [...newInv.items];
                    copy[idx] = { ...copy[idx], quantity: Number(e.target.value) };
                    setNewInv((p) => ({ ...p, items: copy }));
                  }}
                  className="col-span-2 rounded-xl border border-line px-2 py-2 text-xs tabular-nums"
                />
                <input
                  type="number"
                  min="0"
                  required
                  value={it.unitPrice}
                  onChange={(e) => {
                    const copy = [...newInv.items];
                    copy[idx] = { ...copy[idx], unitPrice: Number(e.target.value) };
                    setNewInv((p) => ({ ...p, items: copy }));
                  }}
                  className="col-span-3 rounded-xl border border-line px-2.5 py-2 text-xs tabular-nums"
                />
                <button
                  type="button"
                  disabled={newInv.items.length === 1}
                  onClick={() => setNewInv((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))}
                  className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600 disabled:opacity-30"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-canvas border border-line p-4 space-y-1.5 text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-ink-muted">Subtotal</span>
              <span className="font-semibold">{formatINR(totals.subtotal)}</span>
            </div>
            {newInv.discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span>-{formatINR(newInv.discount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-ink-muted">GST ({newInv.gstRate}%)</span>
              <span className="font-semibold">{formatINR(totals.gstAmount)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-line text-sm font-bold text-navy-900">
              <span>Grand Total</span>
              <span>{formatINR(totals.grandTotal)}</span>
            </div>
          </div>

          <div className="rounded-xl border border-line p-3.5 space-y-3 bg-canvas/40">
            <label className="flex items-center gap-2 text-xs font-semibold text-navy-900 cursor-pointer">
              <input type="checkbox" checked={markPaidNow} onChange={(e) => setMarkPaidNow(e.target.checked)} className="rounded" />
              Payment already received? (Auto-creates a receipt on the Payments page)
            </label>
            {markPaidNow && (
              <div className="grid grid-cols-3 gap-2.5">
                <input
                  type="number"
                  min="1"
                  placeholder={`Amount (${totals.grandTotal})`}
                  value={paidNowForm.amount}
                  onChange={(e) => setPaidNowForm((p) => ({ ...p, amount: e.target.value }))}
                  className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs tabular-nums"
                />
                <select
                  value={paidNowForm.method}
                  onChange={(e) => setPaidNowForm((p) => ({ ...p, method: e.target.value as PaymentMethod }))}
                  className="rounded-lg border border-line bg-white px-2 py-1.5 text-xs"
                >
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="UTR / Ref #"
                  value={paidNowForm.referenceNumber}
                  onChange={(e) => setPaidNowForm((p) => ({ ...p, referenceNumber: e.target.value }))}
                  className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">
              Cancel
            </button>
            <button type="submit" className="rounded-xl bg-navy-900 text-white px-5 py-2 text-xs font-semibold hover:bg-navy-800">
              Issue Invoice
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Record Payment — ${payTarget?.invoiceNumber || ""}`}
        description={payTarget ? `${payTarget.client.name} · Balance due ${formatINR(payTarget.balanceDue)}` : ""}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Amount (INR)</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                max={payTarget?.balanceDue}
                value={payForm.amount}
                onChange={(e) => setPayForm((p) => ({ ...p, amount: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Payment Date</label>
              <input
                type="date"
                required
                value={payForm.paymentDate}
                onChange={(e) => setPayForm((p) => ({ ...p, paymentDate: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Method</label>
              <select
                value={payForm.method}
                onChange={(e) => setPayForm((p) => ({ ...p, method: e.target.value as PaymentMethod }))}
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
              >
                {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">UTR / Reference #</label>
              <input
                type="text"
                placeholder="UTR2026..."
                value={payForm.referenceNumber}
                onChange={(e) => setPayForm((p) => ({ ...p, referenceNumber: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Notes</label>
            <input
              type="text"
              placeholder="Optional receipt note"
              value={payForm.notes}
              onChange={(e) => setPayForm((p) => ({ ...p, notes: e.target.value }))}
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayTarget(null)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">
              Cancel
            </button>
            <button type="submit" className="rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold hover:bg-navy-800">
              Confirm Payment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
