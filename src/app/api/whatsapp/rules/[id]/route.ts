import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: z.string().trim().min(3).max(120).optional(),
  triggerType: z.enum(["BEFORE_DUE", "ON_DUE", "AFTER_DUE", "RENEWAL_UPCOMING"]).optional(),
  daysOffset: z.number().int().min(-60).max(90).optional(),
  templateId: z.string().min(1).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("whatsapp.automations");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return apiError("Invalid rule update.", 400);

    const updated = await prisma.whatsAppRule.update({
      where: { id },
      data: parsed.data,
      include: { template: { select: { id: true, name: true, category: true } } },
    });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "WHATSAPP_RULE_UPDATED",
      entityType: "WHATSAPP_RULE",
      entityId: id,
      details: parsed.data,
      ipAddress: getClientIp(req),
    });
    return apiJson({ rule: updated });
  } catch {
    return apiError("Rule not found.", 404);
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("whatsapp.automations");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  await prisma.whatsAppRule.delete({ where: { id } });
  await logAudit({
    actorId: auth.user.id,
    actorName: auth.user.name,
    actorRole: auth.user.role,
    action: "WHATSAPP_RULE_DELETED",
    entityType: "WHATSAPP_RULE",
    entityId: id,
    ipAddress: getClientIp(req),
  });
  return apiJson({ success: true });
}
