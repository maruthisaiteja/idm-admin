import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";
import { clearSessionCookie, getJwtSecret, getSessionFromCookies, type SessionPayload } from "./auth";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_DEFINITIONS, type PermissionKey, type Role } from "./types";

export const NO_CACHE_HEADERS = {
  "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
  "X-Content-Type-Options": "nosniff",
};

/**
 * Constant-time string comparison to mitigate timing attacks.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * HMAC-SHA256 digest of a 6-digit OTP for secure storage.
 */
export function hashOtp(otp: string): string {
  return crypto.createHmac("sha256", getJwtSecret()).update(otp).digest("hex");
}

// Lightweight in-memory sliding-window rate limiter with auto pruning
interface RateRecord {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateRecord>();

export function checkRateLimit(key: string, maxAttempts: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets.entries()) {
      if (now > v.resetAt) rateBuckets.delete(k);
    }
  }
  const existing = rateBuckets.get(key);
  if (!existing || now > existing.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (existing.count >= maxAttempts) {
    return { allowed: false, retryAfterSec: Math.ceil((existing.resetAt - now) / 1000) };
  }
  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 64);
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim().slice(0, 64);
  return "local";
}

export interface AuthenticatedUser extends SessionPayload {
  avatarUrl: string | null;
  phone: string | null;
}

type GuardSuccess = { user: AuthenticatedUser; errorResponse: null };
type GuardFailure = { user: null; errorResponse: NextResponse };

/**
 * Verifies JWT cookie AND checks DB user active state + tokenVersion for instant session revocation.
 */
export async function requireAuth(): Promise<GuardSuccess | GuardFailure> {
  const session = await getSessionFromCookies();
  if (!session) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: "Authentication required. Please sign in to continue." },
        { status: 401, headers: NO_CACHE_HEADERS }
      ),
    };
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      empCode: true,
      email: true,
      name: true,
      role: true,
      designation: true,
      department: true,
      tokenVersion: true,
      isActive: true,
      avatarUrl: true,
      phone: true,
    },
  });

  if (!dbUser || !dbUser.isActive || dbUser.tokenVersion !== session.tokenVersion) {
    const errorResponse = NextResponse.json(
      { error: "Session expired or revoked. Please sign in again." },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
    clearSessionCookie(errorResponse);
    return {
      user: null,
      errorResponse,
    };
  }

  return {
    user: {
      id: dbUser.id,
      empCode: dbUser.empCode,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role as Role,
      designation: dbUser.designation,
      department: dbUser.department,
      tokenVersion: dbUser.tokenVersion,
      avatarUrl: dbUser.avatarUrl,
      phone: dbUser.phone,
    },
    errorResponse: null,
  };
}

/**
 * Loads the complete effective permissions map for a role from DB (ADMIN always receives all true).
 */
export async function getPermissionsForRole(role: Role): Promise<Record<PermissionKey, boolean>> {
  const map = {} as Record<PermissionKey, boolean>;
  if (role === "ADMIN") {
    for (const def of PERMISSION_DEFINITIONS) map[def.key] = true;
    return map;
  }

  const defaults = DEFAULT_ROLE_PERMISSIONS[role];
  for (const def of PERMISSION_DEFINITIONS) {
    map[def.key] = defaults?.[def.key] ?? false;
  }

  const rows = await prisma.rolePermission.findMany({ where: { role } });
  for (const row of rows) {
    if (row.permissionKey in map) {
      map[row.permissionKey as PermissionKey] = row.allowed;
    }
  }
  return map;
}

export async function requireRole(allowedRoles: Role[]): Promise<GuardSuccess | GuardFailure> {
  const res = await requireAuth();
  if (res.errorResponse) return res;
  if (!allowedRoles.includes(res.user.role)) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: "Access denied. You do not have the required role for this action." },
        { status: 403, headers: NO_CACHE_HEADERS }
      ),
    };
  }
  return res;
}

export async function requirePermission(permission: PermissionKey): Promise<GuardSuccess | GuardFailure> {
  const res = await requireAuth();
  if (res.errorResponse) return res;
  if (res.user.role === "ADMIN") return res;

  const perms = await getPermissionsForRole(res.user.role);
  if (!perms[permission]) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: `Access denied. Missing permission: ${permission}` },
        { status: 403, headers: NO_CACHE_HEADERS }
      ),
    };
  }
  return res;
}

export function verifyCronSecret(req: Request): boolean {
  const configured = process.env.CRON_SECRET?.trim();
  if (!configured) {
    return process.env.NODE_ENV !== "production";
  }
  const authHeader = req.headers.get("authorization") || "";
  const cronHeader = req.headers.get("x-cron-secret") || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const candidate = bearer || cronHeader.trim();
  return timingSafeEqual(candidate, configured);
}

export function apiJson<T>(data: T, status = 200) {
  return NextResponse.json(data, { status, headers: NO_CACHE_HEADERS });
}

export function apiError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status, headers: NO_CACHE_HEADERS });
}
