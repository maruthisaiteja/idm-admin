import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, getPermissionsForRole, requireAuth } from "@/lib/auth-guard";
import { createNotification, logAudit } from "@/lib/audit";
import { computeLeaveWorkingDays, parseWeeklyOffDays } from "@/lib/time";

export const dynamic = "force-dynamic";

const actionSchema = z.object({
  action: z.enum(["APPROVE", "REJECT", "CANCEL"]),
  reviewRemarks: z.string().trim().max(500).optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  try {
    const parsed = actionSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid action.", 400);

    const existing = await prisma.leaveRequest.findUnique({
      where: { id },
      include: { user: { select: { id: true, name: true } } },
    });
    if (!existing) return apiError("Leave request not found.", 404);

    if (parsed.data.action === "CANCEL") {
      if (existing.userId !== auth.user.id && auth.user.role !== "ADMIN") {
        return apiError("You can only cancel your own leave request.", 403);
      }
      if (existing.status !== "PENDING") {
        return apiError("Only pending leave requests can be cancelled.", 409);
      }
      const updated = await prisma.leaveRequest.update({
        where: { id },
        data: { status: "CANCELLED" },
      });
      await logAudit({
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorRole: auth.user.role,
        action: "LEAVE_CANCELLED",
        entityType: "LEAVE_REQUEST",
        entityId: id,
        ipAddress: getClientIp(req),
      });
      return apiJson({ leave: updated });
    }

    // APPROVE / REJECT requires leaves.approve permission
    const perms = await getPermissionsForRole(auth.user.role);
    if (!perms["leaves.approve"]) {
      return apiError("Access denied. You do not have leave approval permission.", 403);
    }
    if (existing.status !== "PENDING") {
      return apiError("This leave request has already been reviewed.", 409);
    }
    if (existing.userId === auth.user.id && auth.user.role !== "ADMIN" && auth.user.role !== "FOUNDER") {
      return apiError("You cannot approve or reject your own leave request.", 403);
    }
    if (!parsed.data.reviewRemarks || parsed.data.reviewRemarks.trim().length < 3) {
      return apiError("Please provide brief review remarks (at least 3 characters).", 400);
    }

    const nextStatus = parsed.data.action === "APPROVE" ? "APPROVED" : "REJECTED";
    const year = Number(existing.fromDate.slice(0, 4));

    const updated = await prisma.$transaction(async (tx) => {
      const current = await tx.leaveRequest.findUnique({ where: { id } });
      if (!current) throw { status: 404, message: "Leave request not found." };
      if (current.status !== "PENDING") {
        throw { status: 409, message: "This leave request has already been reviewed." };
      }

      const saved = await tx.leaveRequest.update({
        where: { id },
        data: {
          status: nextStatus,
          reviewedById: auth.user.id,
          reviewRemarks: parsed.data.reviewRemarks,
          reviewedAt: new Date(),
        },
      });

      if (nextStatus === "APPROVED") {
        await tx.leaveBalance.upsert({
          where: {
            userId_year_leaveType: { userId: current.userId, year, leaveType: current.leaveType },
          },
          update: { used: { increment: current.totalDays } },
          create: {
            userId: current.userId,
            year,
            leaveType: current.leaveType,
            allocated: current.leaveType === "LOP" ? 0 : 12,
            used: current.totalDays,
          },
        });

        const [settings, holidays] = await Promise.all([
          tx.companySettings.findUnique({ where: { id: "default" } }),
          tx.holiday.findMany({ where: { isActive: true } }),
        ]);
        const holidayMap = new Map(holidays.map((h) => [h.dateKey, h.name]));
        const calc = computeLeaveWorkingDays({
          fromDate: current.fromDate,
          toDate: current.toDate,
          dayType: current.dayType as "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF",
          weeklyOffDays: parseWeeklyOffDays(settings?.weeklyOffDaysJson),
          alternateSaturdayOff: settings?.alternateSaturdayOff ?? false,
          holidayMap,
        });

        for (const dateKey of calc.workingDates) {
          const leaveStatus = current.leaveType === "WFH" ? "PRESENT" : current.dayType === "FULL_DAY" ? "ON_LEAVE" : "HALF_DAY";
          await tx.attendance.upsert({
            where: { userId_dateKey: { userId: current.userId, dateKey } },
            update: {
              status: leaveStatus,
              workMode: current.leaveType === "WFH" ? "WFH" : "OFFICE",
              leaveRequestId: current.id,
              note: `Approved ${current.leaveType} leave`,
            },
            create: {
              userId: current.userId,
              dateKey,
              status: leaveStatus,
              workMode: current.leaveType === "WFH" ? "WFH" : "OFFICE",
              leaveRequestId: current.id,
              note: `Approved ${current.leaveType} leave`,
            },
          });
        }
      }

      return saved;
    });

    await createNotification({
      userId: existing.userId,
      title: `Leave ${nextStatus === "APPROVED" ? "Approved" : "Rejected"}`,
      message: `Your ${existing.leaveType} leave (${existing.fromDate} to ${existing.toDate}) was ${nextStatus.toLowerCase()} by ${auth.user.name}. Remarks: ${parsed.data.reviewRemarks}`,
      type: "LEAVE",
      link: "/dashboard/leaves",
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: `LEAVE_${nextStatus}`,
      entityType: "LEAVE_REQUEST",
      entityId: id,
      details: { applicant: existing.user.name, totalDays: existing.totalDays, remarks: parsed.data.reviewRemarks },
      ipAddress: getClientIp(req),
    });

    return apiJson({ leave: updated });
  } catch (err: unknown) {
    if (err && typeof err === "object" && "status" in err && "message" in err) {
      return apiError(String((err as { message: unknown }).message), Number((err as { status: unknown }).status));
    }
    console.error("[Leave PATCH Error]:", err);
    return apiError("Failed to update leave request.", 500);
  }
}
