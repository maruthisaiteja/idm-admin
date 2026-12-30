import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { createNotification, logAudit } from "@/lib/audit";
import { istDateTimeToUtc } from "@/lib/time";

export const dynamic = "force-dynamic";

const reviewSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  reviewRemarks: z.string().trim().min(3, "Provide review remarks.").max(400),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("attendance.override");
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  try {
    const parsed = reviewSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid input.", 400);

    const existing = await prisma.attendanceRegularization.findUnique({ where: { id } });
    if (!existing) return apiError("Regularization request not found.", 404);
    if (existing.status !== "PENDING") return apiError("This request has already been processed.", 409);

    const nextStatus = parsed.data.action === "APPROVE" ? "APPROVED" : "REJECTED";
    const updated = await prisma.attendanceRegularization.update({
      where: { id },
      data: {
        status: nextStatus,
        reviewedById: auth.user.id,
        reviewRemarks: parsed.data.reviewRemarks,
        reviewedAt: new Date(),
      },
    });

    if (nextStatus === "APPROVED") {
      const checkIn = existing.requestedCheckIn
        ? istDateTimeToUtc(existing.dateKey, existing.requestedCheckIn)
        : null;
      const checkOut = existing.requestedCheckOut
        ? istDateTimeToUtc(existing.dateKey, existing.requestedCheckOut)
        : null;
      const workMinutes =
        checkIn && checkOut && checkOut > checkIn
          ? Math.round((checkOut.getTime() - checkIn.getTime()) / 60000)
          : 480;

      await prisma.attendance.upsert({
        where: { userId_dateKey: { userId: existing.userId, dateKey: existing.dateKey } },
        update: {
          status: existing.requestedStatus === "WFH" ? "PRESENT" : existing.requestedStatus,
          workMode: existing.requestedStatus === "WFH" ? "WFH" : "OFFICE",
          checkInTime: checkIn,
          checkOutTime: checkOut,
          workMinutes,
          isRegularized: true,
          regularizedById: auth.user.id,
          regularizationReason: existing.reason,
        },
        create: {
          userId: existing.userId,
          dateKey: existing.dateKey,
          status: existing.requestedStatus === "WFH" ? "PRESENT" : existing.requestedStatus,
          workMode: existing.requestedStatus === "WFH" ? "WFH" : "OFFICE",
          checkInTime: checkIn,
          checkOutTime: checkOut,
          workMinutes,
          isRegularized: true,
          regularizedById: auth.user.id,
          regularizationReason: existing.reason,
        },
      });
    }

    await createNotification({
      userId: existing.userId,
      title: `Regularization ${nextStatus === "APPROVED" ? "Approved" : "Rejected"}`,
      message: `Your attendance regularization for ${existing.dateKey} was ${nextStatus.toLowerCase()}. Remarks: ${parsed.data.reviewRemarks}`,
      type: "ATTENDANCE",
      link: "/dashboard/attendance",
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: `REGULARIZATION_${nextStatus}`,
      entityType: "ATTENDANCE_REGULARIZATION",
      entityId: id,
      details: { dateKey: existing.dateKey, reviewRemarks: parsed.data.reviewRemarks },
      ipAddress: getClientIp(req),
    });

    return apiJson({ request: updated });
  } catch (err) {
    console.error("[Regularization Review Error]:", err);
    return apiError("Failed to process regularization request.", 500);
  }
}
