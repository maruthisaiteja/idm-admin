import { prisma } from "@/lib/prisma";
import { apiError, apiJson, requirePermission } from "@/lib/auth-guard";
import { getTodayISTKey, isValidDateKey, isWeeklyOffDate, parseWeeklyOffDays } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requirePermission("attendance.view_all");
  if (auth.errorResponse) return auth.errorResponse;

  const url = new URL(req.url);
  const dateKey = url.searchParams.get("date") || getTodayISTKey();
  if (!isValidDateKey(dateKey)) {
    return apiError("Invalid date format. Expected YYYY-MM-DD.", 400);
  }

  const [settings, holiday, employees, records, leaves, pendingRegularizations] = await Promise.all([
    prisma.companySettings.findUnique({ where: { id: "default" } }),
    prisma.holiday.findUnique({ where: { dateKey } }),
    prisma.user.findMany({
      where: { isActive: true, role: { in: ["EMPLOYEE", "MANAGER"] } },
      select: {
        id: true,
        empCode: true,
        name: true,
        designation: true,
        department: true,
        role: true,
        avatarUrl: true,
        email: true,
        phone: true,
      },
      orderBy: { empCode: "asc" },
    }),
    prisma.attendance.findMany({ where: { dateKey } }),
    prisma.leaveRequest.findMany({
      where: { status: "APPROVED", fromDate: { lte: dateKey }, toDate: { gte: dateKey } },
    }),
    prisma.attendanceRegularization.findMany({
      where: { status: "PENDING" },
      include: {
        user: { select: { id: true, name: true, empCode: true, designation: true, avatarUrl: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const weeklyOffDays = parseWeeklyOffDays(settings?.weeklyOffDaysJson);
  const altSat = settings?.alternateSaturdayOff ?? false;
  const isWeekOff = isWeeklyOffDate(dateKey, weeklyOffDays, altSat);
  const activeHoliday = holiday?.isActive ? holiday : null;
  const today = getTodayISTKey();

  const recMap = new Map(records.map((r) => [r.userId, r]));
  const leaveMap = new Map(leaves.map((l) => [l.userId, l]));

  const roster = employees.map((emp) => {
    const rec = recMap.get(emp.id) || null;
    const leave = leaveMap.get(emp.id) || null;
    let status = "UNMARKED";
    if (rec) status = rec.status;
    else if (activeHoliday) status = "HOLIDAY";
    else if (isWeekOff) status = "WEEK_OFF";
    else if (leave) status = "ON_LEAVE";
    else if (dateKey < today) status = "ABSENT";

    return {
      ...emp,
      status,
      leaveType: leave?.leaveType ?? null,
      attendance: rec,
    };
  });

  const stats = {
    total: roster.length,
    present: roster.filter((r) => r.status === "PRESENT").length,
    late: roster.filter((r) => r.status === "LATE").length,
    halfDay: roster.filter((r) => r.status === "HALF_DAY").length,
    onLeave: roster.filter((r) => r.status === "ON_LEAVE").length,
    absentOrUnmarked: roster.filter((r) => r.status === "ABSENT" || r.status === "UNMARKED").length,
  };

  return apiJson({
    dateKey,
    isWeekOff,
    holiday: activeHoliday,
    stats,
    roster,
    pendingRegularizations,
  });
}
