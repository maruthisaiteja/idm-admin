import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { apiError, apiJson, getClientIp, getPermissionsForRole, requireAuth } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { getCurrentMonthIST, getCurrentYearIST } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  const perms = await getPermissionsForRole(auth.user.role);
  const isSelf = auth.user.id === id;
  if (!isSelf && !perms["employees.view_directory"]) {
    return apiError("Access denied.", 403);
  }

  const canViewSalary = isSelf || perms["employees.view_salary"];
  const year = getCurrentYearIST();
  const month = getCurrentMonthIST();

  const employee = await prisma.user.findUnique({
    where: { id },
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
      leaveBalances: { where: { year }, orderBy: { leaveType: "asc" } },
      attendanceRecords: {
        where: { dateKey: { startsWith: month } },
        orderBy: { dateKey: "desc" },
      },
      leaveRequests: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  });

  if (!employee) return apiError("Employee not found.", 404);
  return apiJson({ employee, canViewSalary, canManage: perms["employees.manage"] });
}

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(25).optional().nullable(),
  whatsappPhone: z.string().trim().max(25).optional().nullable(),
  emergencyContact: z.string().trim().max(30).optional().nullable(),
  bio: z.string().trim().max(600).optional().nullable(),
  skills: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  // Admin/Manager privileged fields
  role: z.enum(["ADMIN", "FOUNDER", "MANAGER", "EMPLOYEE"]).optional(),
  designation: z.string().trim().min(2).max(100).optional(),
  department: z.string().trim().min(2).max(80).optional(),
  employmentType: z.enum(["FULL_TIME", "CONTRACT", "INTERN"]).optional(),
  workLocation: z.string().trim().max(120).optional(),
  monthlySalary: z.number().nonnegative().optional().nullable(),
  reportingManagerId: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  resetPassword: z.string().min(8).optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  const perms = await getPermissionsForRole(auth.user.role);
  const isSelf = auth.user.id === id;
  const canManage = perms["employees.manage"];
  if (!isSelf && !canManage) {
    return apiError("Access denied.", 403);
  }

  try {
    const parsed = updateSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid update payload.", 400);

    const data = parsed.data;
    const updateData: Record<string, unknown> = {};

    // Self-editable fields
    if (data.phone !== undefined) updateData.phone = data.phone;
    if (data.whatsappPhone !== undefined) updateData.whatsappPhone = data.whatsappPhone;
    if (data.emergencyContact !== undefined) updateData.emergencyContact = data.emergencyContact;
    if (data.bio !== undefined) updateData.bio = data.bio;
    if (data.skills !== undefined) updateData.skillsJson = JSON.stringify(data.skills);

    // Management fields
    if (canManage) {
      if (data.name !== undefined) updateData.name = data.name;
      if (data.designation !== undefined) updateData.designation = data.designation;
      if (data.department !== undefined) updateData.department = data.department;
      if (data.employmentType !== undefined) updateData.employmentType = data.employmentType;
      if (data.workLocation !== undefined) updateData.workLocation = data.workLocation;
      if (data.reportingManagerId !== undefined) updateData.reportingManagerId = data.reportingManagerId || null;
      if (data.monthlySalary !== undefined && perms["employees.view_salary"]) {
        updateData.monthlySalary = data.monthlySalary;
      }
      if (data.role !== undefined) {
        if (data.role === "ADMIN" && auth.user.role !== "ADMIN") {
          return apiError("Only a System Admin can assign the ADMIN role.", 403);
        }
        updateData.role = data.role;
        updateData.tokenVersion = { increment: 1 };
      }
      if (data.isActive !== undefined) {
        if (id === auth.user.id && !data.isActive) {
          return apiError("You cannot deactivate your own account.", 400);
        }
        updateData.isActive = data.isActive;
        if (!data.isActive) updateData.tokenVersion = { increment: 1 };
      }
      if (data.resetPassword) {
        updateData.passwordHash = await hashPassword(data.resetPassword);
        updateData.tokenVersion = { increment: 1 };
      }
    }

    const updated = await prisma.user.update({
      where: { id },
      data: updateData,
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
        isActive: true,
        monthlySalary: canManage && perms["employees.view_salary"],
      },
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: isSelf && !canManage ? "PROFILE_UPDATED" : "EMPLOYEE_UPDATED",
      entityType: "USER",
      entityId: id,
      details: { fields: Object.keys(updateData).filter((k) => k !== "passwordHash") },
      ipAddress: getClientIp(req),
    });

    return apiJson({ employee: updated });
  } catch (err) {
    console.error("[Employee PATCH Error]:", err);
    return apiError("Failed to update employee profile.", 500);
  }
}
