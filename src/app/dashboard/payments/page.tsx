"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, IndianRupee, Plus, Printer, Search } from "lucide-react";
import { EmptyState, Modal, PageSkeleton, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { formatDateKey, formatINR, getTodayISTKey } from "@/lib/time";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/types";
import { csvEscape } from "@/lib/utils";

interface PaymentRow {
  id: string;
  receiptNumber: string | null;
  amount: number;
  paymentDate: string;
  method: string;
  referenceNumber: string | null;
  notes: string | null;
  invoice: {
    id: string;
    invoiceNumber: string;
    totalAmount: number;
    balanceDue: number;
    status: string;
    items: Array<{ description: string }>;
    client: { id: string; clientCode: string; name: string; phone: string };
  };
  recordedBy?: { name: string; empCode: string } | null;
}

interface PendingInvRow {
  id: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  status: string;
  items: Array<{ description: string }>;
  client: { id: string; clientCode: string; name: string; phone: string };
}

export default function PaymentsPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"received" | "pending">("received");
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [pending, setPending] = useState<PendingInvRow[]>([]);
  const [summary, setSummary] = useState({ totalCollected: 0, paymentsCount: 0, pendingBalance: 0, pendingCount: 0 });
  const [canRecord, setCanRecord] = useState(false);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState("ALL");
  const [method, setMethod] = useState("ALL");
  const [search, setSearch] = useState("");

  // Record Payment Modal
  const [recOpen, setRecOpen] = useState(false);
  const [recForm, setRecForm] = useState({
    invoiceId: "",
    amount: "",
    paymentDate: getTodayISTKey(),
    method: "UPI" as PaymentMethod,
    referenceNumber: "",
    notes: "",
  });

  // Receipt Preview Modal
  const [receipt, setReceipt] = useState<PaymentRow | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (month !== "ALL") qs.set("month", month);
      if (method !== "ALL") qs.set("method", method);
      if (search.trim()) qs.set("search", search.trim());
      const res = await fetch(`/api/payments?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setPayments(d.payments || []);
        setPending(d.pendingReceivables || []);
        setSummary(d.summary);
        setCanRecord(Boolean(d.canRecord));
      }
    } finally {
      setLoading(false);
    }
  }, [month, method, search]);

  useEffect(() => {
    load();
  }, [load]);

  const openCollect = (inv: PendingInvRow) => {
    setRecForm({
      invoiceId: inv.id,
      amount: String(inv.balanceDue),
      paymentDate: getTodayISTKey(),
      method: "UPI",
      referenceNumber: "",
      notes: "",
    });
    setRecOpen(true);
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...recForm, amount: Number(recForm.amount) }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Payment failed", json.error);
    toast.success(
      `Receipt ${json.payment.receiptNumber} created`,
      `Linked invoice is now ${json.invoice.status}.`
    );
    setRecOpen(false);
    load();
  };

  const exportCSV = () => {
    const headers = ["Receipt #", "Date", "Invoice #", "Client", "Service", "Method", "Reference", "Amount"];
    const rows = payments.map((p) => [
      p.receiptNumber || "",
      p.paymentDate,
      p.invoice.invoiceNumber,
      p.invoice.client.name,
      p.invoice.items[0]?.description || "",
      p.method,
      p.referenceNumber || "",
      p.amount,
    ]);
    const csv = [headers, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `idm-payments-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">Payments &amp; Receipts</h1>
          <p className="text-sm text-ink-muted mt-1">
            Dedicated payment ledger auto-synced with invoices — every collection generates a sequential receipt number.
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
          {canRecord && (
            <button
              type="button"
              onClick={() => {
                setRecForm({ invoiceId: pending[0]?.id || "", amount: pending[0] ? String(pending[0].balanceDue) : "", paymentDate: getTodayISTKey(), method: "UPI", referenceNumber: "", notes: "" });
                setRecOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-4 py-2 text-xs font-semibold text-white transition-transform active:scale-[0.96]"
            >
              <Plus className="h-4 w-4 text-gold-500" />
              Record Payment
            </button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Total Received</p>
          <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-1.5">{formatINR(summary.totalCollected)}</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Receipts Issued</p>
          <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{summary.paymentsCount}</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Pending to Collect</p>
          <p className="text-2xl font-bold text-rose-700 tabular-nums mt-1.5">{formatINR(summary.pendingBalance)}</p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Unpaid / Partial Invoices</p>
          <p className="text-2xl font-bold text-navy-900 tabular-nums mt-1.5">{summary.pendingCount}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-xl bg-white border border-line p-1">
        <button
          type="button"
          onClick={() => setTab("received")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            tab === "received" ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
          }`}
        >
          Received Payments ({payments.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("pending")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            tab === "pending" ? "bg-navy-900 text-white" : "text-ink-muted hover:text-ink"
          }`}
        >
          Pending Collections ({pending.length})
        </button>
      </div>

      {/* Filters */}
      <div className="card-surface p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search receipt #, invoice #, client, or UTR reference..."
            className="w-full rounded-xl border border-line bg-white pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-medium">
          <option value="ALL">All Months</option>
          <option value="2026-11">November 2026</option>
          <option value="2026-12">December 2026</option>
          <option value="2027-01">January 2027</option>
        </select>
        {tab === "received" && (
          <select value={method} onChange={(e) => setMethod(e.target.value)} className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-medium">
            <option value="ALL">All Methods</option>
            {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        )}
      </div>

      {/* TAB 1: Received Payments */}
      {tab === "received" && (
        <div className="card-surface overflow-hidden">
          {payments.length === 0 ? (
            <EmptyState icon={<IndianRupee className="h-5 w-5" />} title="No payments found" description="Try clearing your filters or record a new payment." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                    <th className="py-3 px-5">Receipt #</th>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Client &amp; Service</th>
                    <th className="py-3 px-3">Invoice #</th>
                    <th className="py-3 px-3">Method</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-5 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line tabular-nums">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-canvas/50">
                      <td className="py-3.5 px-5 font-mono font-semibold text-navy-900 whitespace-nowrap">
                        {p.receiptNumber || "—"}
                      </td>
                      <td className="py-3.5 px-3 text-ink-muted whitespace-nowrap">{formatDateKey(p.paymentDate)}</td>
                      <td className="py-3.5 px-3">
                        <p className="font-semibold text-ink">{p.invoice.client.name}</p>
                        <p className="text-[11px] text-ink-muted">{p.invoice.items[0]?.description || "—"}</p>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-navy-700 whitespace-nowrap">
                        <Link href={`/dashboard/invoices/${p.invoice.id}/print`} target="_blank" className="hover:underline">
                          {p.invoice.invoiceNumber}
                        </Link>
                      </td>
                      <td className="py-3.5 px-3">
                        <StatusBadge status="PAID" label={p.method.replace("_", " ")} />
                      </td>
                      <td className="py-3.5 px-3 text-right font-bold text-emerald-700 whitespace-nowrap">
                        {formatINR(p.amount)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => setReceipt(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-white hover:bg-canvas px-2.5 py-1 text-[11px] font-semibold text-navy-900"
                        >
                          <Printer className="h-3 w-3" />
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Pending Collections */}
      {tab === "pending" && (
        <div className="card-surface overflow-hidden">
          {pending.length === 0 ? (
            <EmptyState icon={<IndianRupee className="h-5 w-5" />} title="All invoices settled!" description="Zero pending collections for this filter." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                    <th className="py-3 px-5">Invoice #</th>
                    <th className="py-3 px-3">Client</th>
                    <th className="py-3 px-3">Due Date</th>
                    <th className="py-3 px-3 text-right">Total</th>
                    <th className="py-3 px-3 text-right">Balance Due</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line tabular-nums">
                  {pending.map((inv) => (
                    <tr key={inv.id} className="hover:bg-canvas/50">
                      <td className="py-3.5 px-5 font-mono font-semibold text-navy-900 whitespace-nowrap">{inv.invoiceNumber}</td>
                      <td className="py-3.5 px-3 font-semibold text-ink">{inv.client.name}</td>
                      <td className="py-3.5 px-3 text-ink-muted whitespace-nowrap">{formatDateKey(inv.dueDate)}</td>
                      <td className="py-3.5 px-3 text-right">{formatINR(inv.totalAmount)}</td>
                      <td className="py-3.5 px-3 text-right font-bold text-rose-700">{formatINR(inv.balanceDue)}</td>
                      <td className="py-3.5 px-3"><StatusBadge status={inv.status} /></td>
                      <td className="py-3.5 px-5 text-right">
                        {canRecord && (
                          <button
                            type="button"
                            onClick={() => openCollect(inv)}
                            className="inline-flex items-center gap-1 rounded-lg bg-navy-900 hover:bg-navy-800 text-white px-3 py-1.5 text-[11px] font-semibold"
                          >
                            <IndianRupee className="h-3 w-3 text-gold-500" />
                            Collect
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

      {/* Record Payment Modal */}
      <Modal open={recOpen} onClose={() => setRecOpen(false)} title="Record Client Payment" description="Automatically generates a receipt and updates the invoice status.">
        <form onSubmit={handleSubmitPayment} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Select Open Invoice</label>
            <select
              required
              value={recForm.invoiceId}
              onChange={(e) => {
                const inv = pending.find((i) => i.id === e.target.value);
                setRecForm((p) => ({ ...p, invoiceId: e.target.value, amount: inv ? String(inv.balanceDue) : p.amount }));
              }}
              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs"
            >
              <option value="">Choose invoice...</option>
              {pending.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} — {inv.client.name} (Due {formatINR(inv.balanceDue)})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Amount (INR)</label>
              <input type="number" required min="1" step="0.01" value={recForm.amount} onChange={(e) => setRecForm((p) => ({ ...p, amount: e.target.value }))} className="w-full rounded-xl border border-line px-3 py-2 text-xs tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Payment Date</label>
              <input type="date" required value={recForm.paymentDate} onChange={(e) => setRecForm((p) => ({ ...p, paymentDate: e.target.value }))} className="w-full rounded-xl border border-line px-3 py-2 text-xs" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Method</label>
              <select value={recForm.method} onChange={(e) => setRecForm((p) => ({ ...p, method: e.target.value as PaymentMethod }))} className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs">
                {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">UTR / Reference #</label>
              <input type="text" placeholder="Optional" value={recForm.referenceNumber} onChange={(e) => setRecForm((p) => ({ ...p, referenceNumber: e.target.value }))} className="w-full rounded-xl border border-line px-3 py-2 text-xs font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Notes</label>
            <input type="text" placeholder="Optional note" value={recForm.notes} onChange={(e) => setRecForm((p) => ({ ...p, notes: e.target.value }))} className="w-full rounded-xl border border-line px-3 py-2 text-xs" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRecOpen(false)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">Cancel</button>
            <button type="submit" className="rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold">Save Payment &amp; Issue Receipt</button>
          </div>
        </form>
      </Modal>

      {/* Receipt Preview Modal */}
      <Modal open={Boolean(receipt)} onClose={() => setReceipt(null)} title="Payment Receipt" maxWidth="max-w-md">
        {receipt && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-3 border-b border-line pb-4">
              <img src="/logo/idm-logo.jpg" alt="IDM Smart Tech" className="h-11 w-11 rounded-xl object-cover border border-line" />
              <div>
                <p className="text-sm font-bold text-navy-900">IDM Smart Tech</p>
                <p className="font-mono text-[11px] text-navy-700">{receipt.receiptNumber}</p>
              </div>
            </div>
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-center">
              <p className="text-[11px] font-semibold text-emerald-800">Amount Received</p>
              <p className="text-2xl font-bold text-emerald-900 tabular-nums mt-0.5">{formatINR(receipt.amount)}</p>
            </div>
            <div className="space-y-2 tabular-nums">
              <div className="flex justify-between"><span className="text-ink-muted">Client</span><span className="font-semibold text-ink">{receipt.invoice.client.name}</span></div>
              <div className="flex justify-between"><span className="text-ink-muted">Invoice #</span><span className="font-mono text-navy-900">{receipt.invoice.invoiceNumber}</span></div>
              <div className="flex justify-between"><span className="text-ink-muted">Payment Date</span><span>{formatDateKey(receipt.paymentDate)}</span></div>
              <div className="flex justify-between"><span className="text-ink-muted">Method</span><span>{receipt.method.replace("_", " ")}</span></div>
              {receipt.referenceNumber && <div className="flex justify-between"><span className="text-ink-muted">UTR / Ref</span><span className="font-mono">{receipt.referenceNumber}</span></div>}
              {receipt.notes && <p className="pt-2 border-t border-line text-ink-muted">{receipt.notes}</p>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
