"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { formatDateKey, formatINR } from "@/lib/time";

interface QuoteDetail {
  quoteNumber: string;
  title: string;
  prospectName: string;
  prospectPhone: string | null;
  prospectEmail: string | null;
  prospectLocation: string | null;
  issueDate: string;
  validUntil: string;
  subtotal: number;
  discount: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  status: string;
  scopeNotes: string | null;
  termsAndConditions: string | null;
  items: Array<{ id: string; serviceName: string; deliverables: string | null; quantity: number; unitPrice: number; amount: number }>;
}

interface CompanyInfo {
  companyName: string;
  tagline: string;
  email: string;
  phone: string;
  address: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  upiId: string;
  website: string;
}

export default function PrintableQuotationPage() {
  const params = useParams<{ id: string }>();
  const [quote, setQuote] = useState<QuoteDetail | null>(null);
  const [company, setCompany] = useState<CompanyInfo | null>(null);

  useEffect(() => {
    fetch(`/api/quotations/${params.id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setQuote(d.quotation);
        setCompany(d.company);
      });
  }, [params.id]);

  if (!quote || !company) {
    return <div className="p-12 text-center text-sm text-ink-muted">Loading quotation proposal...</div>;
  }

  return (
    <div className="min-h-screen bg-canvas py-8 px-4">
      <div className="no-print max-w-[820px] mx-auto mb-5 flex items-center justify-between">
        <Link
          href="/dashboard/quotations"
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-canvas"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Quotations
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl bg-navy-900 hover:bg-navy-800 px-4 py-2 text-xs font-semibold text-white"
        >
          <Printer className="h-4 w-4 text-gold-500" />
          Print / Save PDF Proposal
        </button>
      </div>

      <article className="print-sheet max-w-[820px] mx-auto bg-white border border-line rounded-2xl shadow-sm p-8 sm:p-12 space-y-7">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 border-b border-line pb-6">
          <div className="flex items-start gap-4">
            <img src="/logo/idm-logo.jpg" alt="IDM Smart Tech" className="h-14 w-14 rounded-xl object-cover border border-line" />
            <div>
              <h1 className="text-xl font-bold text-navy-900">{company.companyName}</h1>
              <p className="text-xs text-ink-muted mt-0.5">{company.tagline}</p>
              <p className="text-[11px] text-ink-muted mt-2 max-w-xs leading-relaxed">{company.address}</p>
              <p className="text-[11px] text-ink-muted mt-1">{company.phone} &middot; {company.email}</p>
            </div>
          </div>

          <div className="sm:text-right">
            <p className="text-2xl font-bold tracking-tight text-navy-900">QUOTATION</p>
            <p className="font-mono text-sm font-semibold text-navy-700 mt-1">{quote.quoteNumber}</p>
            <div className="mt-3 text-xs space-y-1 tabular-nums">
              <p><span className="text-ink-muted">Date:</span> <strong>{formatDateKey(quote.issueDate)}</strong></p>
              <p><span className="text-ink-muted">Valid Until:</span> <strong>{formatDateKey(quote.validUntil)}</strong></p>
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-6">
          <div>
            <p className="text-xs font-semibold text-ink-muted mb-1">Prepared For</p>
            <p className="text-base font-bold text-navy-900">{quote.prospectName}</p>
            {quote.prospectLocation && <p className="text-xs text-ink-muted mt-0.5">{quote.prospectLocation}</p>}
            {quote.prospectPhone && <p className="text-xs text-ink-muted mt-0.5 tabular-nums">{quote.prospectPhone}</p>}
            {quote.prospectEmail && <p className="text-xs text-ink-muted mt-0.5">{quote.prospectEmail}</p>}
          </div>
          <div className="rounded-xl bg-navy-50 border border-navy-100 p-4">
            <p className="text-[11px] font-semibold text-navy-700">Proposal Subject</p>
            <p className="text-sm font-bold text-navy-900 mt-1">{quote.title}</p>
          </div>
        </div>

        {quote.scopeNotes && (
          <div className="text-xs text-ink leading-relaxed bg-canvas rounded-xl border border-line p-4">
            <p className="font-bold text-navy-900 mb-1">Scope Overview</p>
            <p>{quote.scopeNotes}</p>
          </div>
        )}

        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-navy-900 text-white text-xs">
              <th className="py-2.5 px-4 rounded-tl-lg">#</th>
              <th className="py-2.5 px-3">Service &amp; Deliverables</th>
              <th className="py-2.5 px-3 text-right">Qty</th>
              <th className="py-2.5 px-3 text-right">Rate</th>
              <th className="py-2.5 px-4 text-right rounded-tr-lg">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line text-xs">
            {quote.items.map((it, i) => (
              <tr key={it.id}>
                <td className="py-3.5 px-4 tabular-nums text-ink-muted align-top">{i + 1}</td>
                <td className="py-3.5 px-3">
                  <p className="font-bold text-navy-900">{it.serviceName}</p>
                  {it.deliverables && <p className="text-[11px] text-ink-muted mt-1 leading-relaxed">{it.deliverables}</p>}
                </td>
                <td className="py-3.5 px-3 text-right tabular-nums align-top">{it.quantity}</td>
                <td className="py-3.5 px-3 text-right tabular-nums align-top">{formatINR(it.unitPrice)}</td>
                <td className="py-3.5 px-4 text-right font-semibold tabular-nums align-top">{formatINR(it.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-end">
          <div className="w-full sm:w-72 space-y-2 text-xs tabular-nums">
            <div className="flex justify-between"><span className="text-ink-muted">Subtotal</span><span className="font-semibold">{formatINR(quote.subtotal)}</span></div>
            {quote.discount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>-{formatINR(quote.discount)}</span></div>}
            {quote.gstRate > 0 && <div className="flex justify-between"><span className="text-ink-muted">GST ({quote.gstRate}%)</span><span>{formatINR(quote.gstAmount)}</span></div>}
            <div className="flex justify-between pt-2.5 border-t-2 border-navy-900 text-base font-bold text-navy-900">
              <span>Total Proposal</span>
              <span>{formatINR(quote.totalAmount)}</span>
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-6 border-t border-line pt-5 text-xs">
          <div>
            <p className="font-bold text-navy-900 mb-1.5">Terms &amp; Conditions</p>
            <p className="text-[11px] text-ink-muted whitespace-pre-wrap leading-relaxed">
              {quote.termsAndConditions || "Valid for 15 days from date of issue."}
            </p>
          </div>
          <div className="rounded-xl bg-canvas border border-line p-4 space-y-1 text-[11px]">
            <p className="font-bold text-navy-900 mb-1">Payment Details (Upon Acceptance)</p>
            <p>Bank: {company.bankName}</p>
            <p className="font-mono">A/c: {company.bankAccountNumber} &middot; IFSC: {company.bankIfsc}</p>
            <p className="font-mono">UPI: <strong>{company.upiId}</strong></p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-8 pt-8 border-t border-line text-xs">
          <div>
            <p className="text-ink-muted">Accepted by Client</p>
            <div className="mt-8 border-t border-line pt-1 text-[11px] text-ink-muted">Name, Signature &amp; Date</div>
          </div>
          <div className="sm:text-right">
            <p className="font-semibold text-navy-900">For {company.companyName}</p>
            <div className="mt-8 border-t border-line pt-1 text-[11px] text-ink-muted">Authorized Signatory</div>
          </div>
        </div>
      </article>
    </div>
  );
}
