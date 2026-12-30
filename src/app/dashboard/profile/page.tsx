"use client";

import React, { useState } from "react";
import { Lock, Save } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Avatar, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";
import { formatDateKey } from "@/lib/time";
import { ROLE_LABELS } from "@/lib/types";

export default function ProfilePage() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [profile, setProfile] = useState({
    phone: user?.phone || "",
    whatsappPhone: user?.whatsappPhone || "",
    emergencyContact: user?.emergencyContact || "",
    bio: user?.bio || "",
  });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [saving, setSaving] = useState(false);

  if (!user) return null;

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/employees/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      if (!res.ok) return toast.error("Could not update profile");
      toast.success("Profile updated");
      refresh();
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.newPassword !== pw.confirmPassword) {
      return toast.error("New passwords do not match.");
    }
    setSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: pw.currentPassword,
          newPassword: pw.newPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) return toast.error("Password change failed", json.error);
      toast.success("Password updated", "Other active sessions have been revoked.");
      setPw({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-navy-900">My Profile &amp; Security</h1>
        <p className="text-sm text-ink-muted mt-1">Manage your personal contact information and ERP password.</p>
      </div>

      <div className="card-surface p-6 flex flex-col sm:flex-row sm:items-center gap-5">
        <Avatar name={user.name} src={user.avatarUrl} size="xl" />
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-bold text-navy-900">{user.name}</h2>
            <StatusBadge status={user.role} label={ROLE_LABELS[user.role]} />
          </div>
          <p className="text-sm text-ink-muted">{user.designation} &middot; {user.department}</p>
          <p className="text-xs text-ink-muted font-mono">
            {user.empCode} &middot; {user.email} &middot; Joined {formatDateKey(user.joiningDate)}
          </p>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <form onSubmit={saveProfile} className="card-surface p-6 space-y-4">
          <h3 className="text-sm font-bold text-navy-900">Contact &amp; Bio</h3>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Phone</label>
            <input
              type="text"
              value={profile.phone}
              onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))}
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Emergency Contact</label>
            <input
              type="text"
              value={profile.emergencyContact}
              onChange={(e) => setProfile((p) => ({ ...p, emergencyContact: e.target.value }))}
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Short Bio</label>
            <textarea
              rows={3}
              value={profile.bio}
              onChange={(e) => setProfile((p) => ({ ...p, bio: e.target.value }))}
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold hover:bg-navy-800"
          >
            <Save className="h-3.5 w-3.5 text-gold-500" />
            Save Profile
          </button>
        </form>

        <form onSubmit={changePassword} className="card-surface p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-navy-900" />
            <h3 className="text-sm font-bold text-navy-900">Change Password</h3>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Current Password</label>
            <input
              type="password"
              required
              value={pw.currentPassword}
              onChange={(e) => setPw((p) => ({ ...p, currentPassword: e.target.value }))}
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">New Password (8+ chars, 1 uppercase, 1 number)</label>
            <input
              type="password"
              required
              minLength={8}
              value={pw.newPassword}
              onChange={(e) => setPw((p) => ({ ...p, newPassword: e.target.value }))}
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">Confirm New Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={pw.confirmPassword}
              onChange={(e) => setPw((p) => ({ ...p, confirmPassword: e.target.value }))}
              className="w-full rounded-xl border border-line px-3 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 text-white px-4 py-2 text-xs font-semibold hover:bg-navy-800"
          >
            Update Password
          </button>
        </form>
      </div>
    </div>
  );
}
