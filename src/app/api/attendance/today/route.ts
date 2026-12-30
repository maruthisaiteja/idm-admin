import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import {
  evaluateLateStatus,
  getTodayISTKey,
  isWeeklyOffDate,
  parseWeeklyOffDays,
} from "@/lib/time";

export const dynamic = "force-dynamic";

async function getTodayContext(userId: string) {
  const today = getTodayISTKey();
  const [settings, holiday, approvedLeave, attendance] = await Promise.all([
    prisma.companySettings.findUnique({ where: { id: "default" } }),
    prisma.holiday.findUnique({ where: { dateKey: today } }),
    prisma.leaveRequest.findFirst({
      where: {
        userId,
        status: "APPROVED",
        fromDate: { lte: today },
        toDate: { gte: today },
      },
    }),
    prisma.attendance.findUnique({
      where: { userId_dateKey: { userId, dateKey: today } },
    }),
  ]);

  const weeklyOffDays = parseWeeklyOffDays(settings?.weeklyOffDaysJson);
  const altSat = settings?.alternateSaturdayOff ?? false;
  const isWeekOff = isWeeklyOffDate(today, weeklyOffDays, altSat);
  const activeHoliday = holiday && holiday.isActive ? holiday : null;

  return {
    today,
    settings,
    isWeekOff,
    holiday: activeHoliday,
    approvedLeave,
    attendance,
  };
}

export async function GET() {
  const auth = await requirePermission("attendance.self");
  if (auth.errorResponse) return auth.errorResponse;

  const ctx = await getTodayContext(auth.user.id);
  const canCheckIn =
    !ctx.attendance?.checkInTime &&
    !ctx.isWeekOff &&
    !ctx.holiday &&
    !(ctx.approvedLeave && ctx.approvedLeave.dayType === "FULL_DAY");

  const canCheckOut = Boolean(ctx.attendance?.checkInTime && !ctx.attendance?.checkOutTime);

  return apiJson({
    serverTimeUtc: new Date().toISOString(),
    todayKey: ctx.today,
    isWeekOff: ctx.isWeekOff,
    holiday: ctx.holiday,
    approvedLeave: ctx.approvedLeave,
    attendance: ctx.attendance,
    canCheckIn,
    canCheckOut,
    policy: {
      officeStartTime: ctx.settings?.officeStartTime || "09:30",
      officeEndTime: ctx.settings?.officeEndTime || "18:30",
      gracePeriodMins: ctx.settings?.gracePeriodMins ?? 15,
      halfDayHours: ctx.settings?.halfDayHours ?? 4.5,
      fullDayHours: ctx.settings?.fullDayHours ?? 8.0,
    },
  });
}

const checkInSchema = z.object({
  workMode: z.enum(["OFFICE", "WFH", "CLIENT_SITE"]).default("OFFICE"),
  note: z.string().trim().max(300).optional(),
});

/**
 * STRICT same-day check-in. Server determines IST date & time — client cannot spoof dates.
 */
export async function POST(req: Request) {
  const auth = await requirePermission("attendance.self");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const raw = await req.json().catch(() => ({}));
    const parsed = checkInSchema.safeParse(raw);
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid check-in data.", 400);

    const ctx = await getTodayContext(auth.user.id);

    if (ctx.isWeekOff) {
      return apiError("Today is a weekly off (Sunday/Holiday policy). Attendance check-in is closed.", 400);
    }
    if (ctx.holiday) {
      return apiError(`Today is an official holiday: ${ctx.holiday.name}. Attendance check-in is closed.`, 400);
    }
    if (ctx.approvedLeave && ctx.approvedLeave.dayType === "FULL_DAY") {
      return apiError("You have an approved full-day leave for today. Check-in is not required.", 400);
    }
    if (ctx.attendance?.checkInTime) {
      return apiError("You have already checked in for today.", 409);
    }

    const now = new Date();
    const officeStart = ctx.settings?.officeStartTime || "09:30";
    const grace = ctx.settings?.gracePeriodMins ?? 15;
    const { isLate, lateByMinutes } = evaluateLateStatus(now, officeStart, grace);
    const status = isLate ? "LATE" : "PRESENT";
    const ip = getClientIp(req);

    const record = await prisma.attendance.upsert({
      where: { userId_dateKey: { userId: auth.user.id, dateKey: ctx.today } },
      update: {
        status,
        checkInTime: now,
        workMode: parsed.data.workMode,
        isLate,
        lateByMinutes,
        note: parsed.data.note || null,
        ipAddress: ip,
      },
      create: {
        userId: auth.user.id,
        dateKey: ctx.today,
        status,
        checkInTime: now,
        workMode: parsed.data.workMode,
        isLate,
        lateByMinutes,
        note: parsed.data.note || null,
        ipAddress: ip,
      },
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "ATTENDANCE_CHECK_IN",
      entityType: "ATTENDANCE",
      entityId: record.id,
      details: { dateKey: ctx.today, workMode: parsed.data.workMode, isLate, lateByMinutes },
      ipAddress: ip,
    });

    return apiJson({ attendance: record, message: isLate ? `Checked in (Late by ${lateByMinutes} min)` : "Checked in on time!" }, 201);
  } catch (err) {
    console.error("[Check-In Error]:", err);
    return apiError("Unable to mark attendance check-in.", 500);
  }
}

const checkOutSchema = z.object({
  note: z.string().trim().max(300).optional(),
});

/**
 * STRICT same-day check-out. Computes net workMinutes and evaluates HALF_DAY threshold.
 */
export async function PATCH(req: Request) {
  const auth = await requirePermission("attendance.self");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const raw = await req.json().catch(() => ({}));
    const parsed = checkOutSchema.safeParse(raw);
    if (!parsed.success) return apiError("Invalid check-out note.", 400);

    const ctx = await getTodayContext(auth.user.id);
    if (!ctx.attendance || !ctx.attendance.checkInTime) {
      return apiError("Please check in before checking out.", 400);
    }
    if (ctx.attendance.checkOutTime) {
      return apiError("You have already checked out for today.", 409);
    }

    const now = new Date();
    const workMinutes = Math.max(
      1,
      Math.round((now.getTime() - new Date(ctx.attendance.checkInTime).getTime()) / 60000)
    );
    const halfDayThresholdMins = Math.round((ctx.settings?.halfDayHours ?? 4.5) * 60);
    let finalStatus = ctx.attendance.status;
    if (workMinutes < halfDayThresholdMins) {
      finalStatus = "HALF_DAY";
    }

    const combinedNote = parsed.data.note
      ? ctx.attendance.note
        ? `${ctx.attendance.note} | Out: ${parsed.data.note}`
        : parsed.data.note
      : ctx.attendance.note;

    const record = await prisma.attendance.update({
      where: { id: ctx.attendance.id },
      data: {
        checkOutTime: now,
        workMinutes,
        status: finalStatus,
        note: combinedNote,
      },
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "ATTENDANCE_CHECK_OUT",
      entityType: "ATTENDANCE",
      entityId: record.id,
      details: { dateKey: ctx.today, workMinutes, finalStatus },
      ipAddress: getClientIp(req),
    });

    return apiJson({ attendance: record, message: "Checked out successfully." });
  } catch (err) {
    console.error("[Check-Out Error]:", err);
    return apiError("Unable to complete check-out.", 500);
  }
}
