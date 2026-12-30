"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Building2, ExternalLink, MessageCircle, Plus, Search } from "lucide-react";
import { Drawer, EmptyState, Modal, PageSkeleton, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { formatDateKey, formatINR } from "@/lib/time";
import { CLIENT_CATEGORIES, SERVICE_CATALOG } from "@/lib/types";
import { safeJsonParse } from "@/lib/utils";

interface ClientRow {
  id: string;
  clientCode: string;
  name: string;
  contactPerson: string | null;
  email: string | null;
  phone: string;
  whatsappNumber: string | null;
  category: string;
  location: string | null;
  gstin: string | null;
  servicesJson: string;
  dueDay: number | null;
  billingCycle: string;
  monthlyRetainer: number;
  status: string;
  nextRenewalDate: string | null;
  notes: string | null;
  outstanding: number;
  overdueCount: number;
  totalBilled: number;
  invoiceCount: number;
  accountManager?: { name: string } | null;
}

export default function ClientsPage() {
  const toast = useToast();
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [serviceFilter, setServiceFilter] = useState("ALL");

  const [selected, setSelected] = useState<ClientRow | null>(null);
  const [clientDetail, setClientDetail] = useState<{
    invoices: Array<{ id: string; invoiceNumber: string; dueDate: string; totalAmount: number; balanceDue: number; status: string }>;
  } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    contactPerson: "",
    email: "",
    phone: "",
    category: "Healthcare",
    location: "Hyderabad",
    gstin: "",
    monthlyRetainer: "35000",
    billingCycle: "MONTHLY",
    services: [] as string[],
    nextRenewalDate: "",
  });

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (category !== "ALL") qs.set("category", category);
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      const res = await fetch(`/api/clients?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setClients(d.clients || []);
        setCanManage(Boolean(d.canManage));
      }
    } finally {
      setLoading(false);
    }
  }, [search, category, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const openClient = async (client: ClientRow) => {
    setSelected(client);
    setClientDetail(null);
    const res = await fetch(`/api/clients/${client.id}`, { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setClientDetail({ invoices: d.client.invoices || [] });
    }
  };

  const toggleService = (svc: string) => {
    setForm((p) => ({
      ...p,
      services: p.services.includes(svc) ? p.services.filter((s) => s !== svc) : [...p.services, svc],
    }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        monthlyRetainer: Number(form.monthlyRetainer || 0),
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Failed to create client", json.error);
    toast.success("Client added", `${json.client.name} (${json.client.clientCode}) created.`);
    setAddOpen(false);
    setForm({
      name: "",
      contactPerson: "",
      email: "",
      phone: "",
      category: "Healthcare",
      location: "Hyderabad",
      gstin: "",
      monthlyRetainer: "35000",
      billingCycle: "MONTHLY",
      services: [],
      nextRenewalDate: "",
    });
    load();
  };

  if (loading) return <PageSkeleton />;

  const displayedClients =
    serviceFilter === "ALL"
      ? clients
      : clients.filter((c) => c.servicesJson.toLowerCase().includes(serviceFilter.toLowerCase()));

  const activeRetainerTotal = displayedClients
    .filter((c) => c.status === "ACTIVE")
    .reduce((s, c) => s + c.monthlyRetainer, 0);
  const outstandingTotal = displayedClients.reduce((s, c) => s + c.outstanding, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">Clients &amp; Retainers</h1>
          <p className="text-sm text-ink-muted mt-1 tabular-nums">
            {displayedClients.length} accounts &middot; Monthly book {formatINR(activeRetainerTotal)} &middot; Outstanding {formatINR(outstandingTotal)}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 px-4 py-2.5 text-xs font-semibold text-white self-start transition-transform active:scale-[0.96]"
          >
            <Plus className="h-4 w-4 text-gold-500" />
            Add Client
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="card-surface p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client name, code, contact, or city..."
            className="w-full rounded-xl border border-line bg-white pl-9 pr-3 py-2 text-xs text-ink focus:border-navy-900 focus:outline-none"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-medium text-ink sm:w-48"
        >
          <option value="ALL">All Categories</option>
          {CLIENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-medium text-ink sm:w-36"
        >
          <option value="ALL">All Status</option>
          <option value="ACTIVE">Active</option>
          <option value="PAUSED">Paused</option>
          <option value="CHURNED">Churned</option>
        </select>
        <select
          value={serviceFilter}
          onChange={(e) => setServiceFilter(e.target.value)}
          className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-medium text-ink sm:w-40"
        >
          <option value="ALL">All Services</option>
          <option value="SEO">SEO</option>
          <option value="Meta Ads">Meta Ads</option>
          <option value="Google Ads">Google Ads</option>
          <option value="Social Media">Social Media</option>
          <option value="Website">Website</option>
        </select>
      </div>

      {/* Clients Table */}
      <div className="card-surface overflow-hidden">
        {displayedClients.length === 0 ? (
          <EmptyState icon={<Building2 className="h-5 w-5" />} title="No clients found" description="Adjust your filters or add a new client account." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-canvas/60 text-[11px] font-semibold text-ink-muted">
                  <th className="py-3 px-5">Client</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Contact</th>
                  <th className="py-3 px-3 text-right">Retainer</th>
                  <th className="py-3 px-3 text-right">Outstanding</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-5 text-right">WhatsApp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {displayedClients.map((c) => {
                  const waDigits = (c.whatsappNumber || c.phone).replace(/\D/g, "");
                  const waHref = `https://wa.me/${waDigits.length === 10 ? "91" + waDigits : waDigits}`;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => openClient(c)}
                      className="hover:bg-canvas/60 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-5">
                        <p className="font-semibold text-navy-900">{c.name}</p>
                        <p className="text-[11px] text-ink-muted font-mono">
                          {c.clientCode}
                          {c.location ? ` · ${c.location}` : ""}
                          {c.dueDay ? ` · Due day ${c.dueDay}` : ""}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-ink-muted whitespace-nowrap">{c.category}</td>
                      <td className="py-3.5 px-3">
                        <p className="font-medium text-ink">{c.contactPerson || "—"}</p>
                        <p className="text-[11px] text-ink-muted tabular-nums">{c.phone}</p>
                      </td>
                      <td className="py-3.5 px-3 text-right font-semibold text-ink tabular-nums whitespace-nowrap">
                        {formatINR(c.monthlyRetainer)}
                      </td>
                      <td className={`py-3.5 px-3 text-right font-bold tabular-nums whitespace-nowrap ${c.overdueCount > 0 ? "text-rose-700" : "text-ink"}`}>
                        {c.outstanding > 0 ? formatINR(c.outstanding) : "—"}
                      </td>
                      <td className="py-3.5 px-3">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="py-3.5 px-5 text-right" onClick={(e) => e.stopPropagation()}>
                        {waDigits.length >= 10 ? (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-800"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Chat
                          </a>
                        ) : (
                          <span className="text-[11px] text-slate-400">No phone</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Client Detail Drawer */}
      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name || ""}
        subtitle={selected ? `${selected.clientCode} · ${selected.category}` : ""}
      >
        {selected && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-canvas border border-line p-3.5">
                <p className="text-ink-muted">Monthly Retainer</p>
                <p className="text-lg font-bold text-navy-900 tabular-nums mt-1">{formatINR(selected.monthlyRetainer)}</p>
              </div>
              <div className="rounded-xl bg-canvas border border-line p-3.5">
                <p className="text-ink-muted">Outstanding Due</p>
                <p className={`text-lg font-bold tabular-nums mt-1 ${selected.overdueCount > 0 ? "text-rose-700" : "text-navy-900"}`}>
                  {formatINR(selected.outstanding)}
                </p>
              </div>
            </div>

            <div className="space-y-2 border-t border-line pt-4">
              <div className="flex justify-between">
                <span className="text-ink-muted">Contact Person</span>
                <span className="font-semibold text-ink">{selected.contactPerson || "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Phone / WhatsApp</span>
                <span className="font-semibold text-ink tabular-nums">{selected.whatsappNumber || selected.phone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Email</span>
                <span className="font-semibold text-ink">{selected.email || "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">GSTIN</span>
                <span className="font-mono text-ink">{selected.gstin || "Unregistered"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Next Renewal</span>
                <span className="font-semibold text-ink tabular-nums">{formatDateKey(selected.nextRenewalDate)}</span>
              </div>
            </div>

            <div className="border-t border-line pt-4">
              <h4 className="font-bold text-navy-900 mb-2">Active Services</h4>
              <div className="flex flex-wrap gap-1.5">
                {safeJsonParse<string[]>(selected.servicesJson, []).map((svc) => (
                  <span key={svc} className="rounded-full bg-navy-50 border border-navy-100 px-2.5 py-1 text-[11px] font-medium text-navy-900">
                    {svc}
                  </span>
                ))}
              </div>
            </div>

            <div className="border-t border-line pt-4">
              <h4 className="font-bold text-navy-900 mb-2">Invoice History</h4>
              {!clientDetail ? (
                <div className="skeleton h-20 w-full" />
              ) : clientDetail.invoices.length === 0 ? (
                <p className="text-ink-muted">No invoices issued yet for this client.</p>
              ) : (
                <div className="space-y-2">
                  {clientDetail.invoices.map((inv) => (
                    <div key={inv.id} className="flex items-center justify-between rounded-xl border border-line px-3.5 py-2.5">
                      <div>
                        <p className="font-mono font-semibold text-navy-900">{inv.invoiceNumber}</p>
                        <p className="text-[11px] text-ink-muted tabular-nums">Due {formatDateKey(inv.dueDate)}</p>
                      </div>
                      <div className="text-right flex items-center gap-2.5">
                        <div>
                          <p className="font-bold text-ink tabular-nums">{formatINR(inv.totalAmount)}</p>
                          <StatusBadge status={inv.status} />
                        </div>
                        <a
                          href={`/dashboard/invoices/${inv.id}/print`}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded-lg border border-line hover:bg-canvas"
                          title="Open printable invoice"
                        >
                          <ExternalLink className="h-3.5 w-3.5 text-navy-700" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Add Client Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add New Client"
        description="Onboard a retainer or project account to IDM Smart Tech ERP."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Company / Client Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Contact Person</label>
              <input
                type="text"
                value={form.contactPerson}
                onChange={(e) => setForm((p) => ({ ...p, contactPerson: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Phone / WhatsApp</label>
              <input
                type="text"
                required
                placeholder="+91 98490 XXXXX"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs bg-white"
              >
                {CLIENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Monthly Retainer (INR)</label>
              <input
                type="number"
                min="0"
                value={form.monthlyRetainer}
                onChange={(e) => setForm((p) => ({ ...p, monthlyRetainer: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Billing Cycle</label>
              <select
                value={form.billingCycle}
                onChange={(e) => setForm((p) => ({ ...p, billingCycle: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs bg-white"
              >
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="ONE_TIME">One-Time</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Next Renewal Date</label>
              <input
                type="date"
                value={form.nextRenewalDate}
                onChange={(e) => setForm((p) => ({ ...p, nextRenewalDate: e.target.value }))}
                className="w-full rounded-xl border border-line px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1.5">Subscribed Services</label>
            <div className="flex flex-wrap gap-1.5">
              {SERVICE_CATALOG.map((svc) => {
                const active = form.services.includes(svc);
                return (
                  <button
                    key={svc}
                    type="button"
                    onClick={() => toggleService(svc)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active ? "bg-navy-900 text-white border-navy-900" : "bg-white text-ink-muted border-line hover:text-ink"
                    }`}
                  >
                    {svc}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted">
              Cancel
            </button>
            <button type="submit" className="rounded-xl bg-navy-900 text-white px-5 py-2 text-xs font-semibold hover:bg-navy-800">
              Add Client
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
