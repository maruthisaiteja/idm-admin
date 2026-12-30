import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { createNotification, logAudit } from "@/lib/audit";
import { istDateTimeToUtc, isValidDateKey } from "@/lib/time";

export const dynamic = "force-dynamic";

const overrideSchema = z.object({
  userId: z.string().min(1),
  dateKey: z.string().refine(isValidDateKey, "Invalid date."),
  status: z.enum(["PRESENT", "LATE", "HALF_DAY", "ON_LEAVE", "ABSENT", "HOLIDAY", "WEEK_OFF"]),
  checkInHHmm: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
  checkOutHHmm: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
  workMode: z.enum(["OFFICE", "WFH", "CLIENT_SITE"]).default("OFFICE"),
  reason: z.string().trim().min(5, "Provide a clear reason for manual override."),
});

export async function POST(req: Request) {
  const auth = await requirePermission("attendance.override");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = overrideSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid override payload.", 400);

    const { userId, dateKey, status, checkInHHmm, checkOutHHmm, workMode, reason } = parsed.data;
    const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true } });
    if (!target) return apiError("Employee not found.", 404);

    const checkInTime = checkInHHmm ? istDateTimeToUtc(dateKey, checkInHHmm) : null;
    const checkOutTime = checkOutHHmm ? istDateTimeToUtc(dateKey, checkOutHHmm) : null;
    const workMinutes =
      checkInTime && checkOutTime && checkOutTime > checkInTime
        ? Math.round((checkOutTime.getTime() - checkInTime.getTime()) / 60000)
        : 0;

    const rec = await prisma.attendance.upsert({
      where: { userId_dateKey: { userId, dateKey } },
      update: {
        status,
        checkInTime,
        checkOutTime,
        workMinutes,
        workMode,
        isRegularized: true,
        regularizedById: auth.user.id,
        regularizationReason: reason,
      },
      create: {
        userId,
        dateKey,
        status,
        checkInTime,
        checkOutTime,
        workMinutes,
        workMode,
        isRegularized: true,
        regularizedById: auth.user.id,
        regularizationReason: reason,
      },
    });

    await createNotification({
      userId,
      title: "Attendance Updated",
      message: `${auth.user.name} marked your attendance for ${dateKey} as ${status}. Reason: ${reason}`,
      type: "ATTENDANCE",
      link: "/dashboard/attendance",
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "ATTENDANCE_OVERRIDE",
      entityType: "ATTENDANCE",
      entityId: rec.id,
      details: { targetUser: target.name, dateKey, status, reason },
      ipAddress: getClientIp(req),
    });

    return apiJson({ attendance: rec });
  } catch (err) {
    console.error("[Override Attendance Error]:", err);
    return apiError("Failed to update attendance record.", 500);
  }
}
