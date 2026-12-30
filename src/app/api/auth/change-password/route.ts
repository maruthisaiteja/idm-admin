import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { attachSessionCookie, createSessionToken, hashPassword, verifyPassword } from "@/lib/auth";
import { apiError, checkRateLimit, getClientIp, NO_CACHE_HEADERS, requireAuth } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import type { Role } from "@/lib/types";

export const dynamic = "force-dynamic";

const schema = z.object({
  currentPassword: z.string().min(1, "Current password is required."),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .regex(/[A-Z]/, "Include at least one uppercase letter.")
    .regex(/[0-9]/, "Include at least one number."),
});

export async function POST(req: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const rl = checkRateLimit(`chpw:${auth.user.id}:${getClientIp(req)}`, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many password change attempts. Try again in ${rl.retryAfterSec}s.` },
      { status: 429, headers: { ...NO_CACHE_HEADERS, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid input.", 400);

    const user = await prisma.user.findUnique({ where: { id: auth.user.id } });
    if (!user) return apiError("Account not found.", 404);

    const matches = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
    if (!matches) return apiError("Current password is incorrect.", 400);

    const newHash = await hashPassword(parsed.data.newPassword);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash, tokenVersion: { increment: 1 } },
    });

    const token = createSessionToken({
      id: updated.id,
      empCode: updated.empCode,
      email: updated.email,
      name: updated.name,
      role: updated.role as Role,
      designation: updated.designation,
      department: updated.department,
      tokenVersion: updated.tokenVersion,
    });

    await logAudit({
      actorId: updated.id,
      actorName: updated.name,
      actorRole: updated.role,
      action: "PASSWORD_CHANGED",
      entityType: "AUTH",
      entityId: updated.id,
      ipAddress: getClientIp(req),
    });

    const res = NextResponse.json({ success: true }, { headers: NO_CACHE_HEADERS });
    attachSessionCookie(res, token);
    return res;
  } catch (err) {
    console.error("[Change Password Error]:", err);
    return apiError("Failed to update password.", 500);
  }
}
