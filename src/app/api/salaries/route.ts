import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requireRole } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  // STRICTLY Founders & System Admin only
  const auth = await requireRole(["ADMIN", "FOUNDER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const url = new URL(req.url);
  const month = url.searchParams.get("month") || "2026-11";

  const [allMonthsSal, allMonthsExp, records, expenses, staff] = await Promise.all([
    prisma.salaryRecord.findMany({ select: { monthKey: true, baseSalary: true, paidAmount: true, dueAmount: true } }),
    prisma.officeExpense.findMany({ select: { monthKey: true, amount: true, status: true } }),
    prisma.salaryRecord.findMany({
      where: month === "ALL" ? undefined : { monthKey: month },
      include: {
        user: {
          select: {
            id: true,
            empCode: true,
            name: true,
            designation: true,
            department: true,
            avatarUrl: true,
            role: true,
          },
        },
      },
      orderBy: [{ monthKey: "desc" }, { user: { empCode: "asc" } }],
    }),
    prisma.officeExpense.findMany({
      where: month === "ALL" ? undefined : { monthKey: month },
      orderBy: [{ monthKey: "desc" }, { category: "asc" }],
    }),
    prisma.user.findMany({
      where: { isActive: true, role: { in: ["EMPLOYEE", "MANAGER"] } },
      select: { id: true, empCode: true, name: true, designation: true, monthlySalary: true },
      orderBy: { empCode: "asc" },
    }),
  ]);

  const monthSet = new Set<string>();
  for (const r of allMonthsSal) monthSet.add(r.monthKey);
  for (const e of allMonthsExp) monthSet.add(e.monthKey);
  const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

  // Real monthly trend across recorded months only
  const trendMap = new Map<string, { month: string; salaries: number; paid: number; due: number; expenses: number }>();
  for (const r of allMonthsSal) {
    const cur = trendMap.get(r.monthKey) || { month: r.monthKey, salaries: 0, paid: 0, due: 0, expenses: 0 };
    cur.salaries += r.baseSalary;
    cur.paid += r.paidAmount;
    cur.due += r.dueAmount;
    trendMap.set(r.monthKey, cur);
  }
  for (const e of allMonthsExp) {
    const cur = trendMap.get(e.monthKey) || { month: e.monthKey, salaries: 0, paid: 0, due: 0, expenses: 0 };
    cur.expenses += e.amount;
    trendMap.set(e.monthKey, cur);
  }

  const totalPayroll = Math.round(records.reduce((s, r) => s + r.baseSalary, 0));
  const totalPaid = Math.round(records.reduce((s, r) => s + r.paidAmount, 0));
  const totalDue = Math.round(records.reduce((s, r) => s + r.dueAmount, 0));
  const officeExpensesTotal = Math.round(expenses.reduce((s, e) => s + e.amount, 0));
  const officeExpensesDue = Math.round(expenses.filter((e) => e.status === "DUE").reduce((s, e) => s + e.amount, 0));

  return apiJson({
    month,
    availableMonths,
    records,
    expenses,
    staff,
    trend: Array.from(trendMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    summary: {
      totalPayroll,
      totalPaid,
      totalDue,
      officeExpensesTotal,
      officeExpensesDue,
      totalOutflow: totalPayroll + officeExpensesTotal,
      pendingCount: records.filter((r) => r.status !== "PAID" && r.baseSalary > 0).length,
      unsetCount: records.filter((r) => r.baseSalary === 0).length,
    },
  });
}

const generateSchema = z.object({
  action: z.literal("GENERATE_MONTH"),
  monthKey: z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM format."),
});

const upsertSchema = z.object({
  action: z.literal("UPSERT_SINGLE").optional(),
  userId: z.string().min(1),
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
  baseSalary: z.number().nonnegative(),
  paidAmount: z.number().nonnegative().default(0),
  paidDate: z.string().optional().nullable(),
  paymentMethod: z.enum(["UPI", "NEFT_RTGS", "BANK_TRANSFER", "CASH"]).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
});

export async function POST(req: Request) {
  const auth = await requireRole(["ADMIN", "FOUNDER"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    if (body?.action === "GENERATE_MONTH") {
      const parsed = generateSchema.safeParse(body);
      if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid month.", 400);

      const staff = await prisma.user.findMany({
        where: { isActive: true, role: { in: ["EMPLOYEE", "MANAGER"] } },
        select: { id: true, monthlySalary: true },
      });

      let created = 0;
      for (const s of staff) {
        const exists = await prisma.salaryRecord.findUnique({
          where: { userId_monthKey: { userId: s.id, monthKey: parsed.data.monthKey } },
        });
        if (exists) continue;
        const base = s.monthlySalary || 0;
        await prisma.salaryRecord.create({
          data: {
            userId: s.id,
            monthKey: parsed.data.monthKey,
            baseSalary: base,
            paidAmount: 0,
            dueAmount: base,
            status: "PENDING",
          },
        });
        created += 1;
      }

      await logAudit({
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorRole: auth.user.role,
        action: "PAYROLL_MONTH_GENERATED",
        entityType: "SALARY",
        details: { monthKey: parsed.data.monthKey, created },
        ipAddress: getClientIp(req),
      });

      return apiJson({ success: true, created, monthKey: parsed.data.monthKey }, 201);
    }

    const parsed = upsertSchema.safeParse(body);
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid salary entry.", 400);
    const d = parsed.data;
    const dueAmount = Math.max(0, d.baseSalary - d.paidAmount);
    const status =
      d.baseSalary === 0
        ? "PENDING"
        : dueAmount <= 0.01
        ? "PAID"
        : d.paidAmount > 0
        ? "PARTIAL"
        : "PENDING";

    const record = await prisma.salaryRecord.upsert({
      where: { userId_monthKey: { userId: d.userId, monthKey: d.monthKey } },
      update: {
        baseSalary: d.baseSalary,
        paidAmount: d.paidAmount,
        dueAmount,
        status,
        paidDate: d.paidDate || null,
        paymentMethod: d.paymentMethod || null,
        notes: d.notes || null,
      },
      create: {
        userId: d.userId,
        monthKey: d.monthKey,
        baseSalary: d.baseSalary,
        paidAmount: d.paidAmount,
        dueAmount,
        status,
        paidDate: d.paidDate || null,
        paymentMethod: d.paymentMethod || null,
        notes: d.notes || null,
      },
    });

    if (d.baseSalary > 0) {
      await prisma.user.update({ where: { id: d.userId }, data: { monthlySalary: d.baseSalary } });
    }

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "SALARY_UPSERTED",
      entityType: "SALARY",
      entityId: record.id,
      details: { monthKey: d.monthKey, baseSalary: d.baseSalary, paidAmount: d.paidAmount, status },
      ipAddress: getClientIp(req),
    });

    return apiJson({ record }, 201);
  } catch (err) {
    console.error("[Salaries POST Error]:", err);
    return apiError("Failed to save salary record.", 500);
  }
}
