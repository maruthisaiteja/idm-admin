"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  Building2,
  CalendarCheck2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Settings,
  UserCircle,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "./AuthContext";
import { Avatar, StatusBadge } from "./ui";
import { cn } from "@/lib/utils";
import { ROLE_LABELS, type PermissionKey } from "@/lib/types";
import { formatDateTimeIST } from "@/lib/time";

interface NavItem {
  label: string;
  executiveLabel?: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  anyPermissions?: PermissionKey[];
  founderOrAdminOnly?: boolean;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  {
    label: "Attendance",
    executiveLabel: "Attendance & Holidays",
    href: "/dashboard/attendance",
    icon: CalendarCheck2,
    anyPermissions: ["attendance.self", "attendance.view_all", "holidays.manage"],
  },
  {
    label: "Leave Requests",
    executiveLabel: "Leave Approvals",
    href: "/dashboard/leaves",
    icon: CalendarClock,
    anyPermissions: ["leaves.apply", "leaves.approve"],
  },
  { label: "Employees", href: "/dashboard/employees", icon: Users, anyPermissions: ["employees.view_directory"] },
  { label: "Salaries", href: "/dashboard/salaries", icon: Wallet, founderOrAdminOnly: true },
  { label: "Clients", href: "/dashboard/clients", icon: Building2, anyPermissions: ["clients.view"] },
  { label: "Quotations", href: "/dashboard/quotations", icon: FileSpreadsheet, anyPermissions: ["quotations.view"] },
  { label: "Invoices", href: "/dashboard/invoices", icon: FileText, anyPermissions: ["invoices.view"] },
  { label: "Payments", href: "/dashboard/payments", icon: IndianRupee, anyPermissions: ["invoices.view"] },
  { label: "WhatsApp Center", href: "/dashboard/whatsapp", icon: MessageCircle, anyPermissions: ["whatsapp.view"] },
  { label: "Reports & Analytics", href: "/dashboard/reports", icon: BarChart3, anyPermissions: ["reports.view"] },
  { label: "Admin Console", href: "/dashboard/admin", icon: Settings, adminOnly: true },
];

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

function LiveISTClock() {
  const [label, setLabel] = useState("");

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setLabel(
        new Intl.DateTimeFormat("en-IN", {
          weekday: "short",
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
          timeZone: "Asia/Kolkata",
        }).format(now)
      );
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);

  if (!label) return null;

  return (
    <div className="hidden md:flex items-center gap-1.5 rounded-lg bg-canvas border border-line px-3 py-1.5 text-xs font-medium text-ink-muted tabular-nums">
      <Clock className="h-3.5 w-3.5 text-navy-700" />
      <span>{label} IST</span>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, can, unreadNotifications, setUnreadNotifications, logout, loading } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  // Close menus on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (userRef.current && !userRef.current.contains(e.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const openNotifications = async () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next) {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnreadNotifications(data.unreadCount || 0);
      }
    }
  };

  const markAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadNotifications(0);
  };

  const isExecutive = user?.role === "FOUNDER" || user?.role === "ADMIN";
  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.adminOnly) return user?.role === "ADMIN";
    if (item.founderOrAdminOnly) return user?.role === "ADMIN" || user?.role === "FOUNDER";
    if (item.anyPermissions && item.anyPermissions.length > 0) {
      return item.anyPermissions.some((p) => can(p));
    }
    return true;
  }).map((item) => ({
    ...item,
    displayLabel: isExecutive && item.executiveLabel ? item.executiveLabel : item.label,
  }));

  const isPrintRoute = pathname.endsWith("/print");
  if (isPrintRoute) {
    return <div className="min-h-screen bg-canvas">{children}</div>;
  }

  return (
    <div className="min-h-screen flex bg-canvas">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "no-print hidden lg:flex flex-col bg-navy-900 text-white shrink-0 sticky top-0 h-screen transition-[width] duration-200 ease-out select-none",
          collapsed ? "w-[76px]" : "w-[252px]"
        )}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between px-4 h-16 border-b border-white/10">
          <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo/idm-logo.jpg"
              alt="IDM Smart Tech"
              className="h-9 w-9 rounded-xl object-cover bg-white shrink-0"
            />
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight tracking-tight text-white truncate">IDM Smart Tech</p>
                <p className="text-[11px] text-gold-500/90 font-medium truncate">Enterprise ERP</p>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:flex h-7 w-7 items-center justify-center rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.displayLabel : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors duration-150 relative",
                  active
                    ? "bg-white/12 text-white"
                    : "text-white/70 hover:bg-white/8 hover:text-white"
                )}
              >
                <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-gold-500" : "text-white/70")} />
                {!collapsed && <span className="truncate">{item.displayLabel}</span>}
                {active && !collapsed && (
                  <span className="ml-auto h-1.5 w-1.5 rounded-full bg-gold-500 shrink-0" />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Bottom User Tile */}
        <div className="p-3 border-t border-white/10">
          <Link
            href="/dashboard/profile"
            className={cn(
              "flex items-center gap-2.5 rounded-xl p-2 hover:bg-white/8 transition-colors",
              collapsed && "justify-center"
            )}
          >
            <Avatar name={user?.name || "IDM"} src={user?.avatarUrl} size="sm" />
            {!collapsed && user && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">{user.name}</p>
                <p className="text-[11px] text-white/60 truncate">{ROLE_LABELS[user.role]}</p>
              </div>
            )}
          </Link>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-navy-950/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-[264px] max-w-[85vw] bg-navy-900 text-white h-full flex flex-col">
            <div className="flex items-center justify-between px-4 h-16 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <img
                  src="/logo/idm-logo.jpg"
                  alt="IDM Smart Tech"
                  className="h-9 w-9 rounded-xl object-cover bg-white"
                />
                <div>
                  <p className="text-sm font-bold text-white">IDM Smart Tech</p>
                  <p className="text-[11px] text-gold-500 font-medium">Enterprise ERP</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 text-white/70 hover:text-white rounded-lg"
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                      active ? "bg-white/12 text-white" : "text-white/75 hover:bg-white/8"
                    )}
                  >
                    <Icon className={cn("h-[18px] w-[18px]", active ? "text-gold-500" : "text-white/70")} />
                    <span>{item.displayLabel}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="p-3 border-t border-white/10">
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-white/80 hover:bg-white/10 transition-colors"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 h-16 bg-white/90 backdrop-blur-md border-b border-line px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden rounded-lg p-2 text-ink hover:bg-canvas transition-colors"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink truncate">
                {visibleNav.find((i) => (i.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(i.href)))?.displayLabel ||
                  (pathname.startsWith("/dashboard/profile") ? "My Profile" : "Workspace")}
              </p>
              {user && (
                <p className="text-[11px] text-ink-muted hidden sm:block truncate">
                  {user.designation} &middot; {user.empCode}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <LiveISTClock />

            {/* Notifications */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={openNotifications}
                aria-label="Notifications"
                className="relative h-9 w-9 rounded-lg border border-line bg-white hover:bg-canvas flex items-center justify-center text-ink-muted hover:text-ink transition-colors"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-navy-900 text-gold-500 text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadNotifications > 9 ? "9+" : unreadNotifications}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white border border-line shadow-xl overflow-hidden z-40">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-line bg-canvas/50">
                    <p className="text-sm font-semibold text-ink">Notifications</p>
                    {unreadNotifications > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="text-xs font-medium text-navy-700 hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-line">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-8 text-center text-xs text-ink-muted">You are all caught up.</p>
                    ) : (
                      notifications.map((n) => (
                        <Link
                          key={n.id}
                          href={n.link || "/dashboard"}
                          onClick={() => setNotifOpen(false)}
                          className={cn(
                            "block px-4 py-3 hover:bg-canvas/70 transition-colors",
                            !n.isRead && "bg-navy-50/50"
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-ink">{n.title}</p>
                            {!n.isRead && <span className="h-2 w-2 rounded-full bg-gold-500 mt-1 shrink-0" />}
                          </div>
                          <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">{n.message}</p>
                          <p className="text-[10px] text-slate-400 mt-1">{formatDateTimeIST(n.createdAt)}</p>
                        </Link>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Dropdown */}
            <div ref={userRef} className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-lg border border-line bg-white hover:bg-canvas pl-1.5 pr-2.5 py-1 transition-colors"
              >
                <Avatar name={user?.name || "IDM"} src={user?.avatarUrl} size="xs" />
                <span className="hidden sm:inline text-xs font-semibold text-ink max-w-[120px] truncate">
                  {user?.name?.split(" ")[0] || "Account"}
                </span>
              </button>

              {userMenuOpen && user && (
                <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-white border border-line shadow-xl overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-line bg-canvas/50">
                    <p className="text-sm font-semibold text-ink truncate">{user.name}</p>
                    <p className="text-xs text-ink-muted truncate">{user.email}</p>
                    <div className="mt-2">
                      <StatusBadge status={user.role} label={ROLE_LABELS[user.role]} />
                    </div>
                  </div>
                  <div className="p-1.5">
                    <Link
                      href="/dashboard/profile"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-ink hover:bg-canvas transition-colors"
                    >
                      <UserCircle className="h-4 w-4 text-ink-muted" />
                      My Profile & Password
                    </Link>
                    <button
                      type="button"
                      onClick={logout}
                      className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 transition-colors"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="skeleton h-8 w-52" />
              <div className="skeleton h-48 w-full" />
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
