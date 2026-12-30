import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { apiError, apiJson, getClientIp, getPermissionsForRole, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { getCurrentYearIST, getTodayISTKey, isValidDateKey } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requirePermission("employees.view_directory");
  if (auth.errorResponse) return auth.errorResponse;

  const perms = await getPermissionsForRole(auth.user.role);
  const canViewSalary = perms["employees.view_salary"];
  const url = new URL(req.url);
  const department = url.searchParams.get("department");
  const search = url.searchParams.get("search")?.trim().toLowerCase();
  const includeInactive = url.searchParams.get("includeInactive") === "true" && perms["employees.manage"];
  const today = getTodayISTKey();

  const employees = await prisma.user.findMany({
    where: {
      ...(includeInactive ? {} : { isActive: true }),
      ...(department && department !== "ALL" ? { department } : {}),
    },
    select: {
      id: true,
      empCode: true,
      name: true,
      email: true,
      phone: true,
      whatsappPhone: true,
      role: true,
      designation: true,
      department: true,
      bio: true,
      avatarUrl: true,
      joiningDate: true,
      employmentType: true,
      workLocation: true,
      monthlySalary: canViewSalary,
      emergencyContact: true,
      skillsJson: true,
      isActive: true,
      reportingManagerId: true,
      reportingManager: { select: { id: true, name: true, designation: true } },
      attendanceRecords: {
        where: { dateKey: today },
        select: { status: true, checkInTime: true, workMode: true },
        take: 1,
      },
    },
    orderBy: { empCode: "asc" },
  });

  const filtered = search
    ? employees.filter(
        (e) =>
          e.name.toLowerCase().includes(search) ||
          e.empCode.toLowerCase().includes(search) ||
          e.designation.toLowerCase().includes(search) ||
          e.email.toLowerCase().includes(search)
      )
    : employees;

  return apiJson({
    employees: filtered.map((e) => ({
      ...e,
      todayAttendance: e.attendanceRecords[0] || null,
      attendanceRecords: undefined,
    })),
    canViewSalary,
    canManage: perms["employees.manage"],
  });
}

const createSchema = z.object({
  empCode: z.string().trim().min(3).max(20),
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  phone: z.string().trim().max(25).optional(),
  role: z.enum(["ADMIN", "FOUNDER", "MANAGER", "EMPLOYEE"]).default("EMPLOYEE"),
  designation: z.string().trim().min(2).max(100),
  department: z.string().trim().min(2).max(80),
  joiningDate: z.string().refine(isValidDateKey, "Invalid joining date."),
  employmentType: z.enum(["FULL_TIME", "CONTRACT", "INTERN"]).default("FULL_TIME"),
  workLocation: z.string().trim().max(120).default("Shamshabad, Hyderabad"),
  monthlySalary: z.number().nonnegative().optional().nullable(),
  reportingManagerId: z.string().optional().nullable(),
  bio: z.string().trim().max(500).optional(),
  password: z.string().min(8, "Initial password must be at least 8 characters."),
});

export async function POST(req: Request) {
  const auth = await requirePermission("employees.manage");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid employee details.", 400);

    const data = parsed.data;
    if (data.role === "ADMIN" && auth.user.role !== "ADMIN") {
      return apiError("Only an existing System Admin can create another Admin account.", 403);
    }

    const email = data.email.toLowerCase();
    const empCode = data.empCode.toUpperCase();
    const exists = await prisma.user.findFirst({ where: { OR: [{ email }, { empCode }] } });
    if (exists) {
      return apiError("An employee with that email or employee code already exists.", 409);
    }

    const [passwordHash, settings] = await Promise.all([
      hashPassword(data.password),
      prisma.companySettings.findUnique({ where: { id: "default" } }),
    ]);

    const created = await prisma.user.create({
      data: {
        empCode,
        name: data.name,
        email,
        phone: data.phone || null,
        whatsappPhone: data.phone || null,
        passwordHash,
        role: data.role,
        designation: data.designation,
        department: data.department,
        joiningDate: data.joiningDate,
        employmentType: data.employmentType,
        workLocation: data.workLocation,
        monthlySalary: data.monthlySalary ?? null,
        reportingManagerId: data.reportingManagerId || null,
        bio: data.bio || null,
        isActive: true,
      },
      select: {
        id: true,
        empCode: true,
        name: true,
        email: true,
        role: true,
        designation: true,
        department: true,
      },
    });

    const year = getCurrentYearIST();
    await prisma.leaveBalance.createMany({
      data: [
        { userId: created.id, year, leaveType: "CL", allocated: settings?.annualCL ?? 12, used: 0 },
        { userId: created.id, year, leaveType: "SL", allocated: settings?.annualSL ?? 10, used: 0 },
        { userId: created.id, year, leaveType: "EL", allocated: settings?.annualEL ?? 15, used: 0 },
        { userId: created.id, year, leaveType: "WFH", allocated: settings?.annualWFH ?? 12, used: 0 },
        { userId: created.id, year, leaveType: "COMP_OFF", allocated: 0, used: 0 },
        { userId: created.id, year, leaveType: "LOP", allocated: 0, used: 0 },
      ],
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "EMPLOYEE_CREATED",
      entityType: "USER",
      entityId: created.id,
      details: { empCode, name: data.name, role: data.role },
      ipAddress: getClientIp(req),
    });

    return apiJson({ employee: created }, 201);
  } catch (err) {
    console.error("[Employee POST Error]:", err);
    return apiError("Failed to create employee.", 500);
  }
}
