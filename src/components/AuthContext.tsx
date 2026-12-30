"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { PermissionKey, Role } from "@/lib/types";

export interface CurrentUser {
  id: string;
  empCode: string;
  name: string;
  email: string;
  phone: string | null;
  whatsappPhone: string | null;
  role: Role;
  designation: string;
  department: string;
  bio: string | null;
  avatarUrl: string | null;
  joiningDate: string;
  employmentType: string;
  workLocation: string;
  emergencyContact: string | null;
  skillsJson: string;
}

export interface CompanyBrief {
  companyName: string;
  tagline: string;
  email: string;
  phone: string;
  officeStartTime: string;
  officeEndTime: string;
  gracePeriodMins: number;
  whatsappProvider: string;
}

interface AuthContextValue {
  user: CurrentUser | null;
  permissions: Record<PermissionKey, boolean>;
  company: CompanyBrief | null;
  unreadNotifications: number;
  loading: boolean;
  can: (perm: PermissionKey) => boolean;
  refresh: () => Promise<void>;
  setUnreadNotifications: (n: number) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [permissions, setPermissions] = useState<Record<PermissionKey, boolean>>(
    {} as Record<PermissionKey, boolean>
  );
  const [company, setCompany] = useState<CompanyBrief | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401) {
        await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
        router.replace("/login");
        router.refresh();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setUser(data.user);
      setPermissions(data.permissions || {});
      setCompany(data.company || null);
      setUnreadNotifications(data.unreadNotifications || 0);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const can = useCallback(
    (perm: PermissionKey) => {
      if (!user) return false;
      if (user.role === "ADMIN") return true;
      return Boolean(permissions[perm]);
    },
    [user, permissions]
  );

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.replace("/login");
    router.refresh();
  }, [router]);

  return (
    <AuthContext.Provider
      value={{ user, permissions, company, unreadNotifications, loading, can, refresh, setUnreadNotifications, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
