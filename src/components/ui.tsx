"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";
import { cn, getInitials } from "@/lib/utils";

export function Avatar({
  name,
  src,
  size = "md",
  className,
}: {
  name: string;
  src?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const sizeClasses = {
    xs: "h-6 w-6 text-[10px]",
    sm: "h-8 w-8 text-xs",
    md: "h-10 w-10 text-xs",
    lg: "h-12 w-12 text-sm",
    xl: "h-16 w-16 text-lg",
  }[size];

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={cn(
          "rounded-full object-cover object-top shrink-0 outline outline-1 outline-black/10 bg-navy-50",
          sizeClasses,
          className
        )}
      />
    );
  }

  return (
    <div
      className={cn(
        "rounded-full bg-navy-900 text-gold-500 font-semibold flex items-center justify-center shrink-0 select-none",
        sizeClasses,
        className
      )}
    >
      {getInitials(name)}
    </div>
  );
}

const BADGE_STYLES: Record<string, string> = {
  // Attendance
  PRESENT: "bg-emerald-50 text-emerald-800 border-emerald-200",
  LATE: "bg-amber-50 text-amber-800 border-amber-200",
  HALF_DAY: "bg-sky-50 text-sky-800 border-sky-200",
  ON_LEAVE: "bg-violet-50 text-violet-800 border-violet-200",
  ABSENT: "bg-rose-50 text-rose-800 border-rose-200",
  HOLIDAY: "bg-gold-soft text-gold-ink border-amber-200",
  WEEK_OFF: "bg-slate-100 text-slate-600 border-slate-200",
  UNMARKED: "bg-slate-100 text-slate-700 border-slate-200",
  // Leaves / General
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  APPROVED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  REJECTED: "bg-rose-50 text-rose-800 border-rose-200",
  CANCELLED: "bg-slate-100 text-slate-600 border-slate-200",
  // Invoices
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
  SENT: "bg-sky-50 text-sky-800 border-sky-200",
  PARTIAL: "bg-amber-50 text-amber-800 border-amber-200",
  PAID: "bg-emerald-50 text-emerald-800 border-emerald-200",
  OVERDUE: "bg-rose-50 text-rose-800 border-rose-200",
  // Clients
  ACTIVE: "bg-emerald-50 text-emerald-800 border-emerald-200",
  PAUSED: "bg-amber-50 text-amber-800 border-amber-200",
  CHURNED: "bg-slate-100 text-slate-600 border-slate-200",
  // Roles
  ADMIN: "bg-navy-900 text-gold-500 border-navy-900",
  FOUNDER: "bg-navy-50 text-navy-900 border-navy-100",
  MANAGER: "bg-sky-50 text-sky-900 border-sky-200",
  EMPLOYEE: "bg-slate-100 text-slate-700 border-slate-200",
  // WhatsApp
  SIMULATED: "bg-sky-50 text-sky-800 border-sky-200",
  FAILED: "bg-rose-50 text-rose-800 border-rose-200",
  OPENED: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

const LABEL_MAP: Record<string, string> = {
  HALF_DAY: "Half Day",
  ON_LEAVE: "On Leave",
  WEEK_OFF: "Week Off",
  CLIENT_SITE: "Client Site",
  NEFT_RTGS: "NEFT / RTGS",
  BANK_TRANSFER: "Bank Transfer",
};

export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  const key = status.toUpperCase();
  const display =
    label ||
    LABEL_MAP[key] ||
    key
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        BADGE_STYLES[key] || "bg-slate-100 text-slate-700 border-slate-200",
        className
      )}
    >
      {display}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = "max-w-xl",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-navy-950/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "relative z-10 w-full rounded-2xl bg-white border border-line shadow-2xl max-h-[90vh] flex flex-col overflow-hidden",
          maxWidth
        )}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-line">
          <div>
            <h3 className="text-base font-bold text-ink">{title}</h3>
            {description && <p className="text-xs text-ink-muted mt-0.5">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:text-ink hover:bg-slate-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  widthClass = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  widthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-navy-950/45 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "relative z-10 w-full h-full bg-white border-l border-line shadow-2xl flex flex-col",
          widthClass
        )}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-line bg-canvas/60">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-ink truncate">{title}</h3>
            {subtitle && <p className="text-xs text-ink-muted mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg p-1.5 text-slate-500 hover:text-ink hover:bg-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto flex-1 px-6 py-5">{children}</div>
      </aside>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6">
      <div className="h-12 w-12 rounded-2xl bg-navy-50 text-navy-700 flex items-center justify-center mb-3">
        {icon}
      </div>
      <h4 className="text-sm font-semibold text-ink">{title}</h4>
      <p className="text-xs text-ink-muted mt-1 max-w-sm leading-relaxed">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="skeleton h-7 w-56" />
          <div className="skeleton h-4 w-80" />
        </div>
        <div className="skeleton h-10 w-36" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="card-surface p-5 space-y-3">
            <div className="skeleton h-4 w-24" />
            <div className="skeleton h-8 w-32" />
            <div className="skeleton h-3 w-20" />
          </div>
        ))}
      </div>
      <div className="card-surface p-6 space-y-3">
        <div className="skeleton h-5 w-40" />
        <div className="skeleton h-64 w-full" />
      </div>
    </div>
  );
}
