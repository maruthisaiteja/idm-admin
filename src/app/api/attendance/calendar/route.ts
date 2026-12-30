import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getPermissionsForRole, requirePermission } from "@/lib/auth-guard";
import {
  getCurrentMonthIST,
  getDayOfWeekFromKey,
  getMonthDateKeys,
  getTodayISTKey,
  isWeeklyOffDate,
  parseWeeklyOffDays,
} from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requirePermission("attendance.self");
  if (auth.errorResponse) return auth.errorResponse;

  const url = new URL(req.url);
  const month = url.searchParams.get("month") || getCurrentMonthIST();
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return apiError("Invalid month format. Expected YYYY-MM.", 400);
  }

  let targetUserId = url.searchParams.get("userId") || auth.user.id;
  if (targetUserId !== auth.user.id) {
    const perms = await getPermissionsForRole(auth.user.role);
    if (!perms["attendance.view_all"]) {
      return apiError("Forbidden: You can only view your own attendance calendar.", 403);
    }
  }

  const today = getTodayISTKey();
  const [settings, user, holidays, records, leaves] = await Promise.all([
    prisma.companySettings.findUnique({ where: { id: "default" } }),
    prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, name: true, empCode: true, designation: true, department: true, avatarUrl: true, joiningDate: true },
    }),
    prisma.holiday.findMany({ where: { isActive: true, dateKey: { startsWith: month } } }),
    prisma.attendance.findMany({ where: { userId: targetUserId, dateKey: { startsWith: month } } }),
    prisma.leaveRequest.findMany({
      where: {
        userId: targetUserId,
        status: "APPROVED",
        fromDate: { lte: `${month}-31` },
        toDate: { gte: `${month}-01` },
      },
    }),
  ]);

  if (!user) return apiError("Employee not found.", 404);

  const weeklyOffDays = parseWeeklyOffDays(settings?.weeklyOffDaysJson);
  const altSat = settings?.alternateSaturdayOff ?? false;
  const holidayMap = new Map(holidays.map((h) => [h.dateKey, h]));
  const recMap = new Map(records.map((r) => [r.dateKey, r]));

  const dateKeys = getMonthDateKeys(month);

  let totalWorkingDays = 0;
  let presentDays = 0;
  let lateDays = 0;
  let halfDays = 0;
  let paidLeaveDays = 0;
  let lopDays = 0;
  let absentDays = 0;
  let weekOffCount = 0;
  let holidayCount = 0;
  let totalWorkMinutes = 0;

  const days = dateKeys.map((dateKey) => {
    const dow = getDayOfWeekFromKey(dateKey);
    const isWeekOff = isWeeklyOffDate(dateKey, weeklyOffDays, altSat);
    const holiday = holidayMap.get(dateKey) || null;
    const rec = recMap.get(dateKey) || null;
    const approvedLeave = leaves.find((l) => l.fromDate <= dateKey && l.toDate >= dateKey) || null;
    const isFuture = dateKey > today;
    const isToday = dateKey === today;
    const beforeJoining = dateKey < user.joiningDate;

    let displayStatus: string = "UPCOMING";
    if (holiday) {
      displayStatus = "HOLIDAY";
      holidayCount += 1;
    } else if (isWeekOff) {
      displayStatus = "WEEK_OFF";
      weekOffCount += 1;
    } else {
      totalWorkingDays += 1;
      if (rec) {
        displayStatus = rec.status;
        totalWorkMinutes += rec.workMinutes;
        if (rec.status === "PRESENT") presentDays += 1;
        else if (rec.status === "LATE") {
          presentDays += 1;
          lateDays += 1;
        } else if (rec.status === "HALF_DAY") {
          halfDays += 1;
        } else if (rec.status === "ON_LEAVE") {
          if (approvedLeave?.leaveType === "LOP") lopDays += 1;
          else paidLeaveDays += 1;
        } else if (rec.status === "ABSENT") {
          absentDays += 1;
        }
      } else if (approvedLeave) {
        displayStatus = "ON_LEAVE";
        if (approvedLeave.leaveType === "LOP") lopDays += 1;
        else paidLeaveDays += 1;
      } else if (beforeJoining) {
        displayStatus = "BEFORE_JOINING";
      } else if (isFuture) {
        displayStatus = "UPCOMING";
      } else if (isToday) {
        displayStatus = "UNMARKED";
      } else {
        displayStatus = "ABSENT";
        absentDays += 1;
      }
    }

    return {
      dateKey,
      dayNumber: Number(dateKey.split("-")[2]),
      dayOfWeek: dow,
      isToday,
      isFuture,
      isWeekOff,
      holidayName: holiday?.name ?? null,
      holidayType: holiday?.type ?? null,
      leaveType: approvedLeave?.leaveType ?? null,
      displayStatus,
      record: rec,
    };
  });

  const elapsedWorkingDays = days.filter(
    (d) => !d.isWeekOff && !d.holidayName && !d.isFuture && d.displayStatus !== "BEFORE_JOINING"
  ).length;
  const effectivePresent = presentDays + halfDays * 0.5;
  const payableDays = effectivePresent + paidLeaveDays + holidayCount + weekOffCount;
  const attendanceRate =
    elapsedWorkingDays > 0
      ? Math.round(((effectivePresent + paidLeaveDays) / elapsedWorkingDays) * 100)
      : 100;

  return apiJson({
    month,
    today,
    user,
    days,
    summary: {
      totalCalendarDays: dateKeys.length,
      totalWorkingDays,
      elapsedWorkingDays,
      presentDays,
      lateDays,
      halfDays,
      paidLeaveDays,
      lopDays,
      absentDays,
      holidayCount,
      weekOffCount,
      payableDays,
      attendanceRate,
      totalWorkMinutes,
    },
  });
}
