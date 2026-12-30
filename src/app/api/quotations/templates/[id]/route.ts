import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const itemSchema = z.object({
  serviceName: z.string().trim().min(2).max(160),
  deliverables: z.string().trim().max(500).optional().default(""),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative(),
});

const patchSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  category: z.string().trim().min(2).max(60).optional(),
  defaultTitle: z.string().trim().min(2).max(200).optional(),
  items: z.array(itemSchema).min(1).optional(),
  scopeNotes: z.string().trim().max(1000).optional().nullable(),
  termsAndConditions: z.string().trim().max(1500).optional().nullable(),
  isActive: z.boolean().optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("quotations.manage");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return apiError("Invalid template update.", 400);

    const data: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.items) {
      data.itemsJson = JSON.stringify(parsed.data.items);
      delete data.items;
    }

    const updated = await prisma.quotationTemplate.update({ where: { id }, data });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "QUOTATION_TEMPLATE_UPDATED",
      entityType: "QUOTATION_TEMPLATE",
      entityId: id,
      ipAddress: getClientIp(req),
    });
    return apiJson({ template: updated });
  } catch {
    return apiError("Template not found.", 404);
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("quotations.manage");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    await prisma.quotationTemplate.delete({ where: { id } });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "QUOTATION_TEMPLATE_DELETED",
      entityType: "QUOTATION_TEMPLATE",
      entityId: id,
      ipAddress: getClientIp(req),
    });
    return apiJson({ success: true });
  } catch {
    return apiError("Template not found.", 404);
  }
}
