import { prisma } from "@/lib/prisma";
import { apiJson, requirePermission } from "@/lib/auth-guard";
import {
  enumerateDateKeys,
  getCurrentYearIST,
  getTodayISTKey,
  isValidDateKey,
  isWeeklyOffDate,
  parseWeeklyOffDays,
} from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requirePermission("reports.view");
  if (auth.errorResponse) return auth.errorResponse;

  const url = new URL(req.url);
  const fromParam = url.searchParams.get("from") || "";
  const toParam = url.searchParams.get("to") || "";
  const serviceFilter = (url.searchParams.get("service") || "ALL").toLowerCase();
  const statusFilter = url.searchParams.get("invoiceStatus") || "ALL";
  const departmentFilter = url.searchParams.get("department") || "ALL";
  const employeeFilter = url.searchParams.get("employeeId") || "ALL";

  const hasFrom = isValidDateKey(fromParam);
  const hasTo = isValidDateKey(toParam);
  const today = getTodayISTKey();
  const year = getCurrentYearIST();

  const dateRangeFilter =
    hasFrom || hasTo
      ? {
          ...(hasFrom ? { gte: fromParam } : {}),
          ...(hasTo ? { lte: toParam } : {}),
        }
      : undefined;

  const monthRangeFilter =
    hasFrom || hasTo
      ? {
          ...(hasFrom ? { gte: fromParam.slice(0, 7) } : {}),
          ...(hasTo ? { lte: toParam.slice(0, 7) } : {}),
        }
      : undefined;

  const canViewSalaries = auth.user.role === "ADMIN" || auth.user.role === "FOUNDER";
  const [settings, holidays, invoices, payments, expenses, salaryRecords, quotations, staffUsers, attendances, leaves, balances] =
    await Promise.all([
      prisma.companySettings.findUnique({ where: { id: "default" } }),
      prisma.holiday.findMany({ where: { isActive: true } }),
      prisma.invoice.findMany({
        where: {
          ...(statusFilter !== "ALL" ? { status: statusFilter } : { status: { not: "CANCELLED" } }),
          ...(dateRangeFilter ? { issueDate: dateRangeFilter } : {}),
        },
        include: {
          client: { select: { id: true, clientCode: true, name: true, category: true, servicesJson: true } },
          items: true,
        },
        orderBy: [{ dueDate: "desc" }],
      }),
      prisma.payment.findMany({
        where: dateRangeFilter ? { paymentDate: dateRangeFilter } : undefined,
        select: { id: true, invoiceId: true, amount: true, method: true, paymentDate: true },
      }),
      canViewSalaries
        ? prisma.officeExpense.findMany({
            where: monthRangeFilter ? { monthKey: monthRangeFilter } : undefined,
            orderBy: { monthKey: "asc" },
          })
        : Promise.resolve([]),
      canViewSalaries
        ? prisma.salaryRecord.findMany({
            where: monthRangeFilter ? { monthKey: monthRangeFilter } : undefined,
            orderBy: { monthKey: "asc" },
          })
        : Promise.resolve([]),
      prisma.quotation.findMany({
        where: dateRangeFilter ? { issueDate: dateRangeFilter } : undefined,
        orderBy: { issueDate: "desc" },
      }),
      prisma.user.findMany({
        where: {
          isActive: true,
          role: { in: ["EMPLOYEE", "MANAGER"] },
          ...(departmentFilter !== "ALL" ? { department: departmentFilter } : {}),
          ...(employeeFilter !== "ALL" ? { id: employeeFilter } : {}),
        },
        select: {
          id: true,
          empCode: true,
          name: true,
          department: true,
          designation: true,
          joiningDate: true,
        },
        orderBy: { empCode: "asc" },
      }),
      prisma.attendance.findMany({
        where: {
          ...(dateRangeFilter ? { dateKey: dateRangeFilter } : {}),
          ...(employeeFilter !== "ALL" ? { userId: employeeFilter } : {}),
        },
      }),
      prisma.leaveRequest.findMany({
        where: {
          ...(dateRangeFilter ? { fromDate: dateRangeFilter } : {}),
          ...(employeeFilter !== "ALL" ? { userId: employeeFilter } : {}),
        },
        include: {
          user: { select: { id: true, empCode: true, name: true, department: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.leaveBalance.findMany({
        where: {
          year,
          ...(employeeFilter !== "ALL" ? { userId: employeeFilter } : {}),
        },
      }),
    ]);

  // --- 1. FINANCE FILTERING & AGGREGATION ---
  const filteredInvoices =
    serviceFilter === "all"
      ? invoices
      : invoices.filter((inv) =>
          inv.items.some((it) => it.description.toLowerCase().includes(serviceFilter))
        );

  const filteredInvoiceIdSet = new Set(filteredInvoices.map((i) => i.id));
  const matchedPayments = payments.filter((p) => filteredInvoiceIdSet.has(p.invoiceId));
  const methodBuckets = new Map<string, { method: string; count: number; amount: number }>();
  for (const p of matchedPayments) {
    const cur = methodBuckets.get(p.method) || { method: p.method, count: 0, amount: 0 };
    cur.count += 1;
    cur.amount += p.amount;
    methodBuckets.set(p.method, cur);
  }
  const paymentsByMethod = Array.from(methodBuckets.values())
    .map((m) => ({ ...m, amount: Math.round(m.amount) }))
    .sort((a, b) => b.amount - a.amount);

  const totalBilled = Math.round(filteredInvoices.reduce((s, i) => s + i.totalAmount, 0));
  const totalCollected = Math.round(filteredInvoices.reduce((s, i) => s + i.paidAmount, 0));
  const totalDue = Math.round(filteredInvoices.reduce((s, i) => s + i.balanceDue, 0));
  const collectionRate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;

  // By Month
  const monthBuckets = new Map<string, { month: string; billed: number; collected: number; due: number; count: number }>();
  for (const inv of filteredInvoices) {
    const m = inv.issueDate.slice(0, 7);
    const cur = monthBuckets.get(m) || { month: m, billed: 0, collected: 0, due: 0, count: 0 };
    cur.billed += inv.totalAmount;
    cur.collected += inv.paidAmount;
    cur.due += inv.balanceDue;
    cur.count += 1;
    monthBuckets.set(m, cur);
  }
  const byMonth = Array.from(monthBuckets.values())
    .map((m) => ({ ...m, billed: Math.round(m.billed), collected: Math.round(m.collected), due: Math.round(m.due) }))
    .sort((a, b) => a.month.localeCompare(b.month));

  // By Service keyword
  const serviceMap = new Map<string, { service: string; billed: number; collected: number; due: number; count: number }>();
  for (const inv of filteredInvoices) {
    const desc = (inv.items[0]?.description || "SEO").toLowerCase();
    let label = "SEO";
    if (desc.includes("google ads") && desc.includes("meta")) label = "Ads Bundle";
    else if (desc.includes("google ads")) label = "Google Ads";
    else if (desc.includes("website") && desc.includes("meta")) label = "Website & Meta Ads";
    else if (desc.includes("meta ads")) label = "Meta Ads";
    else if (desc.includes("website")) label = "Website";
    else if (desc.includes("social media")) label = "Social Media";

    const cur = serviceMap.get(label) || { service: label, billed: 0, collected: 0, due: 0, count: 0 };
    cur.billed += inv.totalAmount;
    cur.collected += inv.paidAmount;
    cur.due += inv.balanceDue;
    cur.count += 1;
    serviceMap.set(label, cur);
  }
  const byService = Array.from(serviceMap.values())
    .map((s) => ({ ...s, billed: Math.round(s.billed), collected: Math.round(s.collected), due: Math.round(s.due) }))
    .sort((a, b) => b.billed - a.billed);

  // By Status
  const statusMap = new Map<string, { status: string; count: number; amount: number }>();
  for (const inv of filteredInvoices) {
    const cur = statusMap.get(inv.status) || { status: inv.status, count: 0, amount: 0 };
    cur.count += 1;
    cur.amount += inv.status === "PAID" ? inv.paidAmount : inv.balanceDue || inv.totalAmount;
    statusMap.set(inv.status, cur);
  }
  const byStatus = Array.from(statusMap.values()).map((s) => ({ ...s, amount: Math.round(s.amount) }));

  // Real Overhead & Net Surplus from SalaryRecord + OfficeExpense (strictly Founder/Admin only)
  const salaryExpenseTotal = canViewSalaries ? Math.round(salaryRecords.reduce((s, r) => s + r.baseSalary, 0)) : 0;
  const salaryPaidTotal = canViewSalaries ? Math.round(salaryRecords.reduce((s, r) => s + r.paidAmount, 0)) : 0;
  const salaryDueTotal = canViewSalaries ? Math.round(salaryRecords.reduce((s, r) => s + r.dueAmount, 0)) : 0;
  const officeExpenseTotal = canViewSalaries ? Math.round(expenses.reduce((s, e) => s + e.amount, 0)) : 0;
  const totalExpenses = salaryExpenseTotal + officeExpenseTotal;
  const netSurplus = totalCollected - totalExpenses;

  // --- 2. ATTENDANCE REPORT (O(N) indexed by userId) ---
  const attFrom = hasFrom ? fromParam : `${today.slice(0, 7)}-01`;
  const attTo = hasTo ? (toParam < today ? toParam : today) : today;
  const weeklyOffDays = parseWeeklyOffDays(settings?.weeklyOffDaysJson);
  const altSat = settings?.alternateSaturdayOff ?? false;
  const holidaySet = new Set(holidays.map((h) => h.dateKey));
  const rangeDates = attFrom <= attTo ? enumerateDateKeys(attFrom, attTo) : [];
  const workingDates = rangeDates.filter((d) => !isWeeklyOffDate(d, weeklyOffDays, altSat) && !holidaySet.has(d));

  const attByUser = new Map<string, typeof attendances>();
  for (const a of attendances) {
    const list = attByUser.get(a.userId) || [];
    list.push(a);
    attByUser.set(a.userId, list);
  }

  const staffAttendance = staffUsers.map((emp) => {
    const rows = attByUser.get(emp.id) || [];
    const present = rows.filter((a) => a.status === "PRESENT").length;
    const late = rows.filter((a) => a.status === "LATE").length;
    const halfDay = rows.filter((a) => a.status === "HALF_DAY").length;
    const onLeave = rows.filter((a) => a.status === "ON_LEAVE").length;
    const workMinutes = rows.reduce((s, a) => s + a.workMinutes, 0);
    const attended = present + late + halfDay * 0.5;
    const totalWorking = workingDates.length;
    const attendanceRate = totalWorking > 0 ? Math.round(((attended + onLeave) / totalWorking) * 100) : 0;
    return {
      id: emp.id,
      empCode: emp.empCode,
      name: emp.name,
      department: emp.department,
      designation: emp.designation,
      workingDays: totalWorking,
      present,
      late,
      halfDay,
      onLeave,
      absent: Math.max(0, totalWorking - (present + late + halfDay + onLeave)),
      workHours: Math.round((workMinutes / 60) * 10) / 10,
      attendanceRate,
    };
  });

  // --- 3. LEAVES REPORT ---
  const staffIds = new Set(staffUsers.map((u) => u.id));
  const filteredLeaves = leaves.filter((l) => staffIds.has(l.userId));
  const leaveByTypeMap = new Map<string, number>();
  const leaveByStatusMap = new Map<string, number>();
  for (const l of filteredLeaves) {
    leaveByTypeMap.set(l.leaveType, (leaveByTypeMap.get(l.leaveType) || 0) + l.totalDays);
    leaveByStatusMap.set(l.status, (leaveByStatusMap.get(l.status) || 0) + 1);
  }
  const balMap = new Map(balances.map((b) => [`${b.userId}:${b.leaveType}`, b]));
  const leaveBalances = staffUsers.map((emp) => {
    const get = (t: string) => {
      const b = balMap.get(`${emp.id}:${t}`);
      return { allocated: b?.allocated ?? 0, used: b?.used ?? 0, remaining: Math.max(0, (b?.allocated ?? 0) - (b?.used ?? 0)) };
    };
    return { id: emp.id, empCode: emp.empCode, name: emp.name, department: emp.department, CL: get("CL"), SL: get("SL"), EL: get("EL"), WFH: get("WFH") };
  });

  // --- 4. QUOTATIONS REPORT ---
  const qWon = quotations.filter((q) => ["ACCEPTED", "CONVERTED"].includes(q.status));
  const qStatusMap = new Map<string, { status: string; count: number; value: number }>();
  for (const q of quotations) {
    const cur = qStatusMap.get(q.status) || { status: q.status, count: 0, value: 0 };
    cur.count += 1;
    cur.value += q.totalAmount;
    qStatusMap.set(q.status, cur);
  }

  const generatedAtIST = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date());

  return apiJson({
    generatedAtIST,
    filters: { from: attFrom, to: attTo, service: serviceFilter, invoiceStatus: statusFilter, department: departmentFilter },
    staffList: staffUsers.map((u) => ({ id: u.id, empCode: u.empCode, name: u.name, department: u.department })),
    finance: {
      totalBilled,
      totalCollected,
      totalDue,
      collectionRate,
      invoiceCount: filteredInvoices.length,
      receiptsCount: matchedPayments.length,
      paymentsByMethod,
      byMonth,
      byService,
      byStatus,
      overhead: canViewSalaries
        ? {
            canView: true,
            salaryExpenseTotal,
            salaryPaidTotal,
            salaryDueTotal,
            officeExpenseTotal,
            totalExpenses,
            netSurplus,
            expenses,
          }
        : {
            canView: false,
            salaryExpenseTotal: 0,
            salaryPaidTotal: 0,
            salaryDueTotal: 0,
            officeExpenseTotal: 0,
            totalExpenses: 0,
            netSurplus: 0,
            expenses: [],
          },
      ledger: filteredInvoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        clientName: inv.client.name,
        clientCode: inv.client.clientCode,
        category: inv.client.category,
        service: inv.items[0]?.description || "SEO",
        issueDate: inv.issueDate,
        dueDate: inv.dueDate,
        totalAmount: Math.round(inv.totalAmount),
        paidAmount: Math.round(inv.paidAmount),
        balanceDue: Math.round(inv.balanceDue),
        status: inv.status,
      })),
    },
    attendance: {
      workingDays: workingDates.length,
      rows: staffAttendance,
    },
    leaves: {
      totalRequests: filteredLeaves.length,
      byType: Array.from(leaveByTypeMap.entries()).map(([type, days]) => ({ type, days })),
      byStatus: Array.from(leaveByStatusMap.entries()).map(([status, count]) => ({ status, count })),
      requests: filteredLeaves,
      balances: leaveBalances,
    },
    quotations: {
      totalCount: quotations.length,
      totalQuotedValue: Math.round(quotations.reduce((s, q) => s + q.totalAmount, 0)),
      wonCount: qWon.length,
      wonValue: Math.round(qWon.reduce((s, q) => s + q.totalAmount, 0)),
      conversionRate: quotations.length > 0 ? Math.round((qWon.length / quotations.length) * 100) : 0,
      byStatus: Array.from(qStatusMap.values()).map((q) => ({ ...q, value: Math.round(q.value) })),
    },
  });
}
