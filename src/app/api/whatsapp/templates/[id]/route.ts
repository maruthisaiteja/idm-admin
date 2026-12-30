import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: z.string().trim().min(3).max(120).optional(),
  category: z.enum(["PAYMENT_REMINDER", "OVERDUE_ALERT", "RENEWAL", "RECEIPT", "GENERAL"]).optional(),
  body: z.string().trim().min(10).max(1500).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("whatsapp.automations");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return apiError("Invalid template update.", 400);

    const data: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.body) {
      const vars = Array.from(
        new Set(Array.from(parsed.data.body.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi), (m) => m[1].toLowerCase()))
      );
      data.variablesJson = JSON.stringify(vars);
    }

    const updated = await prisma.whatsAppTemplate.update({ where: { id }, data });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "WHATSAPP_TEMPLATE_UPDATED",
      entityType: "WHATSAPP_TEMPLATE",
      entityId: id,
      ipAddress: getClientIp(req),
    });
    return apiJson({ template: updated });
  } catch {
    return apiError("Template not found.", 404);
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("whatsapp.automations");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  const rulesUsing = await prisma.whatsAppRule.count({ where: { templateId: id } });
  if (rulesUsing > 0) {
    return apiError("Cannot delete a template currently assigned to an automation rule.", 409);
  }
  await prisma.whatsAppTemplate.delete({ where: { id } });
  await logAudit({
    actorId: auth.user.id,
    actorName: auth.user.name,
    actorRole: auth.user.role,
    action: "WHATSAPP_TEMPLATE_DELETED",
    entityType: "WHATSAPP_TEMPLATE",
    entityId: id,
    ipAddress: getClientIp(req),
  });
  return apiJson({ success: true });
}
