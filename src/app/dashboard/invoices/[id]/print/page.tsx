"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { formatDateKey, formatINR } from "@/lib/time";

interface InvoiceDetail {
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
  notes: string | null;
  client: {
    name: string;
    contactPerson: string | null;
    email: string | null;
    phone: string;
    location: string | null;
    gstin: string | null;
  };
  items: Array<{ id: string; description: string; quantity: number; unitPrice: number; amount: number }>;
  payments: Array<{ id: string; paymentDate: string; amount: number; method: string; referenceNumber: string | null }>;
}

interface CompanyInfo {
  companyName: string;
  tagline: string;
  email: string;
  phone: string;
  address: string;
  gstin: string;
  pan: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  upiId: string;
  website: string;
}

export default function PrintableInvoicePage() {
  const params = useParams<{ id: string }>();
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [company, setCompany] = useState<CompanyInfo | null>(null);

  useEffect(() => {
    fetch(`/api/invoices/${params.id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setInvoice(d.invoice);
        setCompany(d.company);
      });
  }, [params.id]);

  if (!invoice || !company) {
    return <div className="p-12 text-center text-sm text-ink-muted">Loading official tax invoice...</div>;
  }

  return (
    <div className="min-h-screen bg-canvas py-8 px-4">
      <div className="no-print max-w-[820px] mx-auto mb-5 flex items-center justify-between">
        <Link
          href="/dashboard/invoices"
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-canvas"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Invoices
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl bg-navy-900 hover:bg-navy-800 px-4 py-2 text-xs font-semibold text-white"
        >
          <Printer className="h-4 w-4 text-gold-500" />
          Print / Save PDF
        </button>
      </div>

      <article className="print-sheet max-w-[820px] mx-auto bg-white border border-line rounded-2xl shadow-sm p-8 sm:p-12 space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 border-b border-line pb-6">
          <div className="flex items-start gap-4">
            <img src="/logo/idm-logo.jpg" alt="IDM Smart Tech" className="h-14 w-14 rounded-xl object-cover border border-line" />
            <div>
              <h1 className="text-xl font-bold text-navy-900">{company.companyName}</h1>
              <p className="text-xs text-ink-muted mt-0.5">{company.tagline}</p>
              <p className="text-[11px] text-ink-muted mt-2 max-w-xs leading-relaxed">{company.address}</p>
              <p className="text-[11px] text-ink-muted mt-1">{company.phone} &middot; {company.email}</p>
              <p className="text-[11px] font-mono text-navy-900 mt-1">GSTIN: {company.gstin} &middot; PAN: {company.pan}</p>
            </div>
          </div>

          <div className="sm:text-right">
            <p className="text-2xl font-bold tracking-tight text-navy-900">TAX INVOICE</p>
            <p className="font-mono text-sm font-semibold text-navy-700 mt-1">{invoice.invoiceNumber}</p>
            <div className="mt-3 text-xs space-y-1 tabular-nums">
              <p><span className="text-ink-muted">Issue Date:</span> <strong>{formatDateKey(invoice.issueDate)}</strong></p>
              <p><span className="text-ink-muted">Due Date:</span> <strong>{formatDateKey(invoice.dueDate)}</strong></p>
            </div>
            <div className="mt-3 inline-block rounded-md border-2 px-3 py-0.5 text-xs font-bold tracking-wider uppercase border-navy-900 text-navy-900">
              {invoice.status}
            </div>
          </div>
        </div>

        {/* Bill To */}
        <div className="grid sm:grid-cols-2 gap-6">
          <div>
            <p className="text-xs font-semibold text-ink-muted mb-1.5">Bill To</p>
            <p className="text-base font-bold text-navy-900">{invoice.client.name}</p>
            {invoice.client.contactPerson && <p className="text-xs text-ink mt-0.5">Attn: {invoice.client.contactPerson}</p>}
            {invoice.client.location && <p className="text-xs text-ink-muted mt-0.5">{invoice.client.location}</p>}
            <p className="text-xs text-ink-muted mt-0.5">{invoice.client.phone}{invoice.client.email ? ` · ${invoice.client.email}` : ""}</p>
            {invoice.client.gstin && <p className="text-xs font-mono text-navy-900 mt-1">GSTIN: {invoice.client.gstin}</p>}
          </div>
          <div className="rounded-xl bg-canvas border border-line p-4 text-xs space-y-1">
            <p className="font-bold text-navy-900 mb-1.5">Bank &amp; UPI Payment Details</p>
            <p><span className="text-ink-muted">Bank:</span> {company.bankName}</p>
            <p className="font-mono"><span className="font-sans text-ink-muted">A/c No:</span> {company.bankAccountNumber}</p>
            <p className="font-mono"><span className="font-sans text-ink-muted">IFSC:</span> {company.bankIfsc}</p>
            <p className="font-mono"><span className="font-sans text-ink-muted">UPI ID:</span> <strong>{company.upiId}</strong></p>
          </div>
        </div>

        {/* Items Table */}
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-navy-900 text-white text-xs">
              <th className="py-2.5 px-4 rounded-tl-lg">#</th>
              <th className="py-2.5 px-3">Service Description</th>
              <th className="py-2.5 px-3 text-right">Qty</th>
              <th className="py-2.5 px-3 text-right">Rate</th>
              <th className="py-2.5 px-4 text-right rounded-tr-lg">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line text-xs">
            {invoice.items.map((it, i) => (
              <tr key={it.id}>
                <td className="py-3 px-4 tabular-nums text-ink-muted">{i + 1}</td>
                <td className="py-3 px-3 font-medium text-ink">{it.description}</td>
                <td className="py-3 px-3 text-right tabular-nums">{it.quantity}</td>
                <td className="py-3 px-3 text-right tabular-nums">{formatINR(it.unitPrice)}</td>
                <td className="py-3 px-4 text-right font-semibold tabular-nums">{formatINR(it.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Totals */}
        <div className="flex justify-end">
          <div className="w-full sm:w-72 space-y-2 text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-ink-muted">Subtotal</span>
              <span className="font-semibold">{formatINR(invoice.subtotal)}</span>
            </div>
            {invoice.discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span>-{formatINR(invoice.discount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-ink-muted">CGST ({invoice.gstRate / 2}%)</span>
              <span>{formatINR(invoice.gstAmount / 2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">SGST ({invoice.gstRate / 2}%)</span>
              <span>{formatINR(invoice.gstAmount / 2)}</span>
            </div>
            <div className="flex justify-between pt-2.5 border-t-2 border-navy-900 text-sm font-bold text-navy-900">
              <span>Total Amount</span>
              <span>{formatINR(invoice.totalAmount)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Paid Received</span>
              <span className="font-semibold">{formatINR(invoice.paidAmount)}</span>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-line text-sm font-bold text-rose-700">
              <span>Balance Due</span>
              <span>{formatINR(invoice.balanceDue)}</span>
            </div>
          </div>
        </div>

        {/* Payments History */}
        {invoice.payments.length > 0 && (
          <div className="border-t border-line pt-5">
            <p className="text-xs font-bold text-navy-900 mb-2">Recorded Payments</p>
            <div className="space-y-1.5 text-xs tabular-nums">
              {invoice.payments.map((p) => (
                <div key={p.id} className="flex justify-between text-ink-muted">
                  <span>{formatDateKey(p.paymentDate)} &middot; {p.method}{p.referenceNumber ? ` (${p.referenceNumber})` : ""}</span>
                  <span className="font-semibold text-emerald-700">{formatINR(p.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="border-t border-line pt-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-[11px] text-ink-muted">
          <p className="max-w-md leading-relaxed">
            {invoice.notes || "Thank you for your business. This is a computer-generated GST tax invoice."}
          </p>
          <div className="sm:text-right">
            <p className="font-semibold text-navy-900">For {company.companyName}</p>
            <p className="mt-6 border-t border-line pt-1">Authorized Signatory</p>
          </div>
        </div>
      </article>
    </div>
  );
}
