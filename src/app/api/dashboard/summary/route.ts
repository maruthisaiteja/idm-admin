import { prisma } from "@/lib/prisma";
import { apiJson, getPermissionsForRole, requireAuth } from "@/lib/auth-guard";
import {
  getCurrentMonthIST,
  getCurrentYearIST,
  getMonthDateKeys,
  getTodayISTKey,
  isWeeklyOffDate,
  parseWeeklyOffDays,
} from "@/lib/time";
import { syncOverdueInvoices } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const permissions = await getPermissionsForRole(auth.user.role);
  const today = getTodayISTKey();
  const month = getCurrentMonthIST();
  const year = getCurrentYearIST();

  // Keep overdue state fresh for finance roles
  if (permissions["invoices.view"]) {
    await syncOverdueInvoices();
  }

  const [
    settings,
    holidays,
    allMonthHolidays,
    todayAttendance,
    myMonthAttendance,
    myLeaveBalances,
    myRecentLeaves,
    activeEmployees,
    todayRecords,
    pendingLeavesRaw,
    allInvoices,
    activeClientsCount,
    retainersAgg,
    payments,
    recentWhatsAppRaw,
  ] = await Promise.all([
    prisma.companySettings.findUnique({ where: { id: "default" } }),
    prisma.holiday.findMany({
      where: { isActive: true, dateKey: { gte: today } },
      orderBy: { dateKey: "asc" },
      take: 5,
    }),
    prisma.holiday.findMany({
      where: { isActive: true, dateKey: { startsWith: month } },
    }),
    prisma.attendance.findUnique({
      where: { userId_dateKey: { userId: auth.user.id, dateKey: today } },
    }),
    prisma.attendance.findMany({
      where: { userId: auth.user.id, dateKey: { startsWith: month } },
    }),
    prisma.leaveBalance.findMany({
      where: { userId: auth.user.id, year, leaveType: { in: ["CL", "SL", "EL", "WFH"] } },
      orderBy: { leaveType: "asc" },
    }),
    prisma.leaveRequest.findMany({
      where: { userId: auth.user.id },
      orderBy: { createdAt: "desc" },
      take: 4,
    }),
    permissions["attendance.view_all"]
      ? prisma.user.findMany({
          where: { isActive: true, role: { in: ["EMPLOYEE", "MANAGER"] } },
          select: { id: true, name: true, empCode: true, designation: true, department: true, avatarUrl: true, role: true },
          orderBy: { empCode: "asc" },
        })
      : Promise.resolve(null),
    permissions["attendance.view_all"]
      ? prisma.attendance.findMany({ where: { dateKey: today } })
      : Promise.resolve(null),
    permissions["leaves.approve"]
      ? prisma.leaveRequest.findMany({
          where: { status: "PENDING" },
          include: {
            user: { select: { id: true, name: true, empCode: true, designation: true, avatarUrl: true, department: true } },
            handoverTo: { select: { name: true } },
          },
          orderBy: { createdAt: "asc" },
          take: 6,
        })
      : Promise.resolve(null),
    permissions["invoices.view"]
      ? prisma.invoice.findMany({
          where: { status: { not: "CANCELLED" } },
          include: { client: { select: { id: true, name: true, phone: true, whatsappNumber: true, contactPerson: true } } },
          orderBy: { dueDate: "asc" },
        })
      : Promise.resolve(null),
    permissions["invoices.view"]
      ? prisma.client.count({ where: { status: "ACTIVE" } })
      : Promise.resolve(0),
    permissions["invoices.view"]
      ? prisma.client.aggregate({ where: { status: "ACTIVE" }, _sum: { monthlyRetainer: true } })
      : Promise.resolve({ _sum: { monthlyRetainer: 0 } }),
    permissions["invoices.view"]
      ? prisma.payment.findMany({ orderBy: { paymentDate: "asc" } })
      : Promise.resolve(null),
    permissions["whatsapp.view"]
      ? prisma.whatsAppLog.findMany({
          orderBy: { sentAt: "desc" },
          take: 5,
          include: { client: { select: { name: true } }, invoice: { select: { invoiceNumber: true } } },
        })
      : Promise.resolve(null),
  ]);

  const weeklyOffDays = parseWeeklyOffDays(settings?.weeklyOffDaysJson);
  const altSat = settings?.alternateSaturdayOff ?? false;
  const holidayMap = new Map(allMonthHolidays.map((h) => [h.dateKey, h.name]));
  const isTodayWeekOff = isWeeklyOffDate(today, weeklyOffDays, altSat);
  const todayHoliday = holidayMap.get(today) || null;

  const monthKeysElapsed = getMonthDateKeys(month).filter((k) => k <= today);
  const workingDaysElapsed = monthKeysElapsed.filter(
    (k) => !isWeeklyOffDate(k, weeklyOffDays, altSat) && !holidayMap.has(k)
  ).length;

  const myPresentCount = myMonthAttendance.filter((a) =>
    ["PRESENT", "LATE", "HALF_DAY"].includes(a.status)
  ).length;
  const myLateCount = myMonthAttendance.filter((a) => a.status === "LATE").length;
  const myLeaveDays = myMonthAttendance.filter((a) => a.status === "ON_LEAVE").length;

  let teamStats = null;
  if (permissions["attendance.view_all"] && activeEmployees && todayRecords) {
    const recMap = new Map(todayRecords.map((r) => [r.userId, r]));

    const roster = activeEmployees.map((emp) => {
      const rec = recMap.get(emp.id);
      return {
        ...emp,
        status: rec?.status || (todayHoliday ? "HOLIDAY" : isTodayWeekOff ? "WEEK_OFF" : "UNMARKED"),
        checkInTime: rec?.checkInTime ?? null,
        checkOutTime: rec?.checkOutTime ?? null,
        workMode: rec?.workMode ?? null,
        lateByMinutes: rec?.lateByMinutes ?? 0,
      };
    });

    const present = roster.filter((r) => ["PRESENT", "LATE", "HALF_DAY"].includes(r.status)).length;
    const late = roster.filter((r) => r.status === "LATE").length;
    const onLeave = roster.filter((r) => r.status === "ON_LEAVE").length;
    const unmarked = roster.filter((r) => r.status === "UNMARKED").length;

    teamStats = { total: activeEmployees.length, present, late, onLeave, unmarked, roster };
  }

  const pendingLeaves = permissions["leaves.approve"] ? pendingLeavesRaw : null;

  let finance = null;
  if (permissions["invoices.view"] && allInvoices && payments) {
    const totalCollected = payments.reduce((sum, p) => sum + p.amount, 0);
    const pendingReceivables = allInvoices
      .filter((i) => ["SENT", "PARTIAL", "OVERDUE"].includes(i.status))
      .reduce((sum, i) => sum + i.balanceDue, 0);
    const overdueInvoices = allInvoices.filter((i) => i.status === "OVERDUE");
    const overdueAmount = overdueInvoices.reduce((sum, i) => sum + i.balanceDue, 0);

    // Real active months only (no empty fake historical months)
    const activeMonthsSet = new Set<string>();
    for (const inv of allInvoices) {
      if (inv.status !== "DRAFT") activeMonthsSet.add(inv.issueDate.slice(0, 7));
    }
    for (const p of payments) {
      activeMonthsSet.add(p.paymentDate.slice(0, 7));
    }
    const monthsList = Array.from(activeMonthsSet).sort((a, b) => a.localeCompare(b));

    const monthlyTrend = monthsList.map((mKey) => {
      const [yy, mm] = mKey.split("-").map(Number);
      const label = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(
        new Date(Date.UTC(yy, mm - 1, 1))
      );
      const billed = allInvoices
        .filter((inv) => inv.issueDate.startsWith(mKey) && inv.status !== "DRAFT")
        .reduce((s, inv) => s + inv.totalAmount, 0);
      const collected = payments
        .filter((p) => p.paymentDate.startsWith(mKey))
        .reduce((s, p) => s + p.amount, 0);
      return { month: label, monthKey: mKey, billed: Math.round(billed), collected: Math.round(collected) };
    });

    finance = {
      totalCollected: Math.round(totalCollected),
      pendingReceivables: Math.round(pendingReceivables),
      overdueAmount: Math.round(overdueAmount),
      overdueCount: overdueInvoices.length,
      activeClients: activeClientsCount,
      monthlyRetainerBook: Math.round(retainersAgg._sum.monthlyRetainer || 0),
      monthlyTrend,
      urgentInvoices: allInvoices
        .filter((i) => ["OVERDUE", "PARTIAL", "SENT"].includes(i.status) && i.balanceDue > 0)
        .slice(0, 6),
    };
  }

  const recentWhatsApp = permissions["whatsapp.view"] ? recentWhatsAppRaw : null;

  return apiJson({
    today,
    month,
    isTodayWeekOff,
    todayHoliday,
    officeStartTime: settings?.officeStartTime || "09:30",
    officeEndTime: settings?.officeEndTime || "18:30",
    gracePeriodMins: settings?.gracePeriodMins ?? 15,
    todayAttendance,
    myStats: {
      workingDaysElapsed,
      present: myPresentCount,
      late: myLateCount,
      leaveDays: myLeaveDays,
      attendanceRate: workingDaysElapsed > 0 ? Math.round((myPresentCount / workingDaysElapsed) * 100) : 100,
    },
    myLeaveBalances,
    myRecentLeaves,
    upcomingHolidays: holidays,
    teamStats,
    pendingLeaves,
    finance,
    recentWhatsApp,
  });
}
