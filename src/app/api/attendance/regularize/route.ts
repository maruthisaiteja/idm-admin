import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, getPermissionsForRole, requireAuth, requirePermission } from "@/lib/auth-guard";
import { logAudit, notifyApprovers } from "@/lib/audit";
import { getTodayISTKey, isValidDateKey } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const perms = await getPermissionsForRole(auth.user.role);
  if (!perms["attendance.self"] && !perms["attendance.override"] && auth.user.role !== "ADMIN") {
    return apiError("Access denied.", 403);
  }

  const requests = await prisma.attendanceRegularization.findMany({
    where: perms["attendance.override"] || auth.user.role === "ADMIN" ? {} : { userId: auth.user.id },
    include: {
      user: { select: { id: true, name: true, empCode: true, designation: true, avatarUrl: true } },
      reviewedBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return apiJson({ requests });
}

const createSchema = z.object({
  dateKey: z.string().refine(isValidDateKey, "Invalid date."),
  requestedStatus: z.enum(["PRESENT", "HALF_DAY", "WFH"]).default("PRESENT"),
  requestedCheckIn: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:mm format.").optional(),
  requestedCheckOut: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:mm format.").optional(),
  reason: z.string().trim().min(10, "Provide a clear justification (at least 10 characters).").max(500),
});

export async function POST(req: Request) {
  const auth = await requirePermission("attendance.self");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid request.", 400);

    const today = getTodayISTKey();
    if (parsed.data.dateKey > today) {
      return apiError("Cannot request regularization for a future date.", 400);
    }

    const existing = await prisma.attendanceRegularization.findFirst({
      where: { userId: auth.user.id, dateKey: parsed.data.dateKey, status: "PENDING" },
    });
    if (existing) {
      return apiError("A regularization request is already pending for this date.", 409);
    }

    const created = await prisma.attendanceRegularization.create({
      data: {
        userId: auth.user.id,
        dateKey: parsed.data.dateKey,
        requestedStatus: parsed.data.requestedStatus,
        requestedCheckIn: parsed.data.requestedCheckIn || "09:30",
        requestedCheckOut: parsed.data.requestedCheckOut || "18:30",
        reason: parsed.data.reason,
        status: "PENDING",
      },
    });

    await notifyApprovers({
      title: "Attendance Regularization Request",
      message: `${auth.user.name} requested regularization for ${parsed.data.dateKey}.`,
      type: "ATTENDANCE",
      link: "/dashboard/attendance",
      excludeUserId: auth.user.id,
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "REGULARIZATION_REQUESTED",
      entityType: "ATTENDANCE_REGULARIZATION",
      entityId: created.id,
      details: { dateKey: parsed.data.dateKey, reason: parsed.data.reason },
      ipAddress: getClientIp(req),
    });

    return apiJson({ request: created }, 201);
  } catch (err) {
    console.error("[Regularization POST Error]:", err);
    return apiError("Failed to submit regularization request.", 500);
  }
}
