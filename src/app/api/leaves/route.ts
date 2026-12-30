import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, getPermissionsForRole, requireAuth } from "@/lib/auth-guard";
import { logAudit, notifyApprovers } from "@/lib/audit";
import {
  computeLeaveWorkingDays,
  getCurrentYearIST,
  isValidDateKey,
  parseWeeklyOffDays,
} from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const perms = await getPermissionsForRole(auth.user.role);
  const isExecutive = auth.user.role === "FOUNDER" || auth.user.role === "ADMIN";
  const canApply = !isExecutive && perms["leaves.apply"];
  const canApprove = auth.user.role === "ADMIN" || perms["leaves.approve"];

  if (!canApply && !canApprove) {
    return apiError("Access denied.", 403);
  }

  const year = getCurrentYearIST();

  const [settings, holidays, balances, myRequests, teammates] = await Promise.all([
    prisma.companySettings.findUnique({ where: { id: "default" } }),
    prisma.holiday.findMany({ where: { isActive: true }, orderBy: { dateKey: "asc" } }),
    canApply
      ? prisma.leaveBalance.findMany({ where: { userId: auth.user.id, year } })
      : Promise.resolve([]),
    canApply
      ? prisma.leaveRequest.findMany({
          where: { userId: auth.user.id },
          include: {
            handoverTo: { select: { id: true, name: true, empCode: true } },
            reviewedBy: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    prisma.user.findMany({
      where: { isActive: true, id: { not: auth.user.id }, role: { in: ["EMPLOYEE", "MANAGER"] } },
      select: { id: true, name: true, empCode: true, designation: true, department: true },
      orderBy: { empCode: "asc" },
    }),
  ]);

  let teamRequests = null;
  let pendingCount = 0;
  let employeeBalances = null;

  if (canApprove) {
    const [allTeam, allStaff, allBalances] = await Promise.all([
      prisma.leaveRequest.findMany({
        include: {
          user: { select: { id: true, name: true, empCode: true, designation: true, department: true, avatarUrl: true } },
          handoverTo: { select: { id: true, name: true } },
          reviewedBy: { select: { id: true, name: true } },
        },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        take: 200,
      }),
      prisma.user.findMany({
        where: { isActive: true, role: { in: ["EMPLOYEE", "MANAGER"] } },
        select: { id: true, empCode: true, name: true, designation: true, department: true, avatarUrl: true },
        orderBy: { empCode: "asc" },
      }),
      prisma.leaveBalance.findMany({ where: { year } }),
    ]);

    const balMap = new Map(allBalances.map((b) => [`${b.userId}:${b.leaveType}`, b]));

    teamRequests = allTeam.map((req) => {
      const bal = balMap.get(`${req.userId}:${req.leaveType}`);
      const conflicts = allTeam.filter(
        (other) =>
          other.id !== req.id &&
          other.userId !== req.userId &&
          other.status === "APPROVED" &&
          other.fromDate <= req.toDate &&
          other.toDate >= req.fromDate
      ).length;
      return {
        ...req,
        applicantRemaining: bal ? Math.max(0, bal.allocated - bal.used) : null,
        teamConflicts: conflicts,
      };
    });
    pendingCount = allTeam.filter((r) => r.status === "PENDING").length;

    employeeBalances = allStaff.map((emp) => {
      const get = (t: string) => {
        const b = balMap.get(`${emp.id}:${t}`);
        return { allocated: b?.allocated ?? 0, used: b?.used ?? 0, remaining: Math.max(0, (b?.allocated ?? 0) - (b?.used ?? 0)) };
      };
      return {
        ...emp,
        CL: get("CL"),
        SL: get("SL"),
        EL: get("EL"),
        WFH: get("WFH"),
      };
    });
  }

  return apiJson({
    year,
    canApply,
    canApprove,
    balances,
    myRequests,
    teammates,
    teamRequests,
    employeeBalances,
    pendingCount,
    policy: {
      weeklyOffDays: parseWeeklyOffDays(settings?.weeklyOffDaysJson),
      alternateSaturdayOff: settings?.alternateSaturdayOff ?? false,
    },
    holidays: holidays.map((h) => ({ dateKey: h.dateKey, name: h.name, type: h.type })),
  });
}

const leaveSchema = z.object({
  leaveType: z.enum(["CL", "SL", "EL", "WFH", "COMP_OFF", "LOP"]),
  fromDate: z.string().refine(isValidDateKey, "Select a valid start date."),
  toDate: z.string().refine(isValidDateKey, "Select a valid end date."),
  dayType: z.enum(["FULL_DAY", "FIRST_HALF", "SECOND_HALF"]).default("FULL_DAY"),
  reasonCategory: z.enum(["PERSONAL", "MEDICAL", "FAMILY", "EMERGENCY", "WORK_REMOTE", "OTHER"]).default("PERSONAL"),
  reason: z.string().trim().min(12, "Please provide a professional reason (minimum 12 characters).").max(1000),
  handoverToId: z.string().optional().nullable(),
  emergencyContact: z.string().trim().max(30).optional().nullable(),
});

export async function POST(req: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  // Founders & Admins strictly monitor & approve — they do not submit leave requests
  if (auth.user.role === "FOUNDER" || auth.user.role === "ADMIN") {
    return apiError("Founders and Administrators do not submit leave requests. Use this page to review and approve employee requests.", 403);
  }

  const perms = await getPermissionsForRole(auth.user.role);
  if (!perms["leaves.apply"]) {
    return apiError("Access denied. Missing leave application permission.", 403);
  }

  try {
    const parsed = leaveSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid leave application.", 400);

    const data = parsed.data;
    if (data.toDate < data.fromDate) {
      return apiError("End date cannot be earlier than start date.", 400);
    }
    if (data.dayType !== "FULL_DAY" && data.fromDate !== data.toDate) {
      return apiError("Half-day leave can only be applied for a single date.", 400);
    }

    const [settings, holidays] = await Promise.all([
      prisma.companySettings.findUnique({ where: { id: "default" } }),
      prisma.holiday.findMany({ where: { isActive: true } }),
    ]);

    const holidayMap = new Map(holidays.map((h) => [h.dateKey, h.name]));
    const calc = computeLeaveWorkingDays({
      fromDate: data.fromDate,
      toDate: data.toDate,
      dayType: data.dayType,
      weeklyOffDays: parseWeeklyOffDays(settings?.weeklyOffDaysJson),
      alternateSaturdayOff: settings?.alternateSaturdayOff ?? false,
      holidayMap,
    });

    if (calc.totalDays <= 0) {
      return apiError("Selected dates contain only Sundays/weekly offs or official holidays. No leave application is needed.", 400);
    }

    const overlap = await prisma.leaveRequest.findFirst({
      where: {
        userId: auth.user.id,
        status: { in: ["PENDING", "APPROVED"] },
        fromDate: { lte: data.toDate },
        toDate: { gte: data.fromDate },
      },
    });
    if (overlap) {
      return apiError(`You already have a ${overlap.status.toLowerCase()} leave request overlapping ${overlap.fromDate} to ${overlap.toDate}.`, 409);
    }

    const year = Number(data.fromDate.slice(0, 4));
    if (data.leaveType !== "LOP") {
      const bal = await prisma.leaveBalance.findUnique({
        where: { userId_year_leaveType: { userId: auth.user.id, year, leaveType: data.leaveType } },
      });
      const remaining = bal ? bal.allocated - bal.used : 0;
      if (bal && calc.totalDays > remaining) {
        return apiError(
          `Insufficient ${data.leaveType} balance (${remaining} day(s) remaining, requested ${calc.totalDays}). Choose LOP or adjust dates.`,
          400
        );
      }
    }

    const created = await prisma.leaveRequest.create({
      data: {
        userId: auth.user.id,
        leaveType: data.leaveType,
        fromDate: data.fromDate,
        toDate: data.toDate,
        dayType: data.dayType,
        totalDays: calc.totalDays,
        reasonCategory: data.reasonCategory,
        reason: data.reason,
        handoverToId: data.handoverToId || null,
        emergencyContact: data.emergencyContact || null,
        status: "PENDING",
      },
      include: {
        handoverTo: { select: { name: true } },
      },
    });

    await notifyApprovers({
      title: `New Leave Request (${data.leaveType})`,
      message: `${auth.user.name} (${auth.user.empCode}) applied for ${calc.totalDays} day(s) (${data.fromDate} to ${data.toDate}).`,
      type: "LEAVE",
      link: "/dashboard/leaves",
      excludeUserId: auth.user.id,
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "LEAVE_APPLIED",
      entityType: "LEAVE_REQUEST",
      entityId: created.id,
      details: {
        leaveType: data.leaveType,
        fromDate: data.fromDate,
        toDate: data.toDate,
        totalDays: calc.totalDays,
      },
      ipAddress: getClientIp(req),
    });

    return apiJson({ leave: created, calculation: calc }, 201);
  } catch (err) {
    console.error("[Leave POST Error]:", err);
    return apiError("Failed to submit leave request.", 500);
  }
}
