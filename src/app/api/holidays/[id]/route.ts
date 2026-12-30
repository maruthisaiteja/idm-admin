import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  type: z.enum(["NATIONAL", "REGIONAL", "COMPANY", "CUSTOM", "OPTIONAL"]).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  isActive: z.boolean().optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("holidays.manage");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return apiError("Invalid update payload.", 400);

    const updated = await prisma.holiday.update({ where: { id }, data: parsed.data });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "HOLIDAY_UPDATED",
      entityType: "HOLIDAY",
      entityId: id,
      details: parsed.data,
      ipAddress: getClientIp(req),
    });
    return apiJson({ holiday: updated });
  } catch {
    return apiError("Holiday not found.", 404);
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("holidays.manage");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const existing = await prisma.holiday.delete({ where: { id } });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "HOLIDAY_DELETED",
      entityType: "HOLIDAY",
      entityId: id,
      details: { name: existing.name, dateKey: existing.dateKey },
      ipAddress: getClientIp(req),
    });
    return apiJson({ success: true });
  } catch {
    return apiError("Holiday not found.", 404);
  }
}
