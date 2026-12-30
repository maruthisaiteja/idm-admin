import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { attachSessionCookie, createSessionToken, verifyPassword } from "@/lib/auth";
import { apiError, checkRateLimit, getClientIp, NO_CACHE_HEADERS } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import type { Role } from "@/lib/types";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  empId: z.string().trim().min(2, "Enter your Employee ID (e.g. IDM-001).").optional(),
  identifier: z.string().trim().min(2).optional(),
  password: z.string().min(1, "Password is required."),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(parsed.error.issues[0]?.message || "Invalid credentials payload.", 400);
    }

    const rawId = (parsed.data.empId || parsed.data.identifier || "").trim().toUpperCase();
    if (!rawId) {
      return apiError("Employee ID is required (e.g. IDM-001).", 400);
    }

    const rateKey = `login:${ip}:${rawId}`;
    const rate = checkRateLimit(rateKey, 12, 15 * 60 * 1000);
    if (!rate.allowed) {
      return apiError(`Too many sign-in attempts. Retry in ${rate.retryAfterSec} seconds.`, 429);
    }

    // Strict Employee ID only lookup (email login is intentionally disabled)
    const user = await prisma.user.findUnique({
      where: { empCode: rawId },
    });

    if (!user || !user.isActive) {
      await logAudit({
        actorName: rawId,
        actorRole: "UNKNOWN",
        action: "LOGIN_FAILED",
        entityType: "AUTH",
        details: { reason: user ? "ACCOUNT_DISABLED" : "EMP_ID_NOT_FOUND" },
        ipAddress: ip,
      });
      return apiError("Invalid Employee ID or password.", 401);
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      await logAudit({
        actorId: user.id,
        actorName: user.name,
        actorRole: user.role,
        action: "LOGIN_FAILED",
        entityType: "AUTH",
        entityId: user.id,
        details: { reason: "INVALID_PASSWORD" },
        ipAddress: ip,
      });
      return apiError("Invalid Employee ID or password.", 401);
    }

    const token = createSessionToken({
      id: user.id,
      empCode: user.empCode,
      email: user.email,
      name: user.name,
      role: user.role as Role,
      designation: user.designation,
      department: user.department,
      tokenVersion: user.tokenVersion,
    });

    await logAudit({
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: "LOGIN_SUCCESS",
      entityType: "AUTH",
      entityId: user.id,
      details: { method: "EMP_ID_PASSWORD" },
      ipAddress: ip,
    });

    const response = NextResponse.json(
      {
        user: {
          id: user.id,
          empCode: user.empCode,
          email: user.email,
          name: user.name,
          role: user.role,
          designation: user.designation,
          department: user.department,
          avatarUrl: user.avatarUrl,
        },
      },
      { headers: NO_CACHE_HEADERS }
    );
    attachSessionCookie(response, token);
    return response;
  } catch (err) {
    console.error("[Login Error]:", err);
    return apiError("Unable to complete sign-in. Please try again.", 500);
  }
}
