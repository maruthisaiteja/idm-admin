import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("quotations.view");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  const [quotation, company] = await Promise.all([
    prisma.quotation.findUnique({
      where: { id },
      include: {
        items: true,
        client: true,
        createdBy: { select: { name: true, designation: true } },
      },
    }),
    prisma.companySettings.findUnique({ where: { id: "default" } }),
  ]);

  if (!quotation) return apiError("Quotation not found.", 404);
  return apiJson({ quotation, company });
}

const patchSchema = z.object({
  status: z.enum(["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"]).optional(),
  scopeNotes: z.string().trim().max(1200).optional().nullable(),
  termsAndConditions: z.string().trim().max(2000).optional().nullable(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("quotations.manage");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return apiError("Invalid quotation update.", 400);

    const existing = await prisma.quotation.findUnique({ where: { id } });
    if (!existing) return apiError("Quotation not found.", 404);
    if (existing.status === "CONVERTED") {
      return apiError("Converted quotations cannot be changed.", 409);
    }

    const updated = await prisma.quotation.update({ where: { id }, data: parsed.data });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "QUOTATION_UPDATED",
      entityType: "QUOTATION",
      entityId: id,
      details: parsed.data,
      ipAddress: getClientIp(req),
    });
    return apiJson({ quotation: updated });
  } catch {
    return apiError("Failed to update quotation.", 500);
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("quotations.manage");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  const existing = await prisma.quotation.findUnique({ where: { id } });
  if (!existing) return apiError("Quotation not found.", 404);
  if (existing.status === "CONVERTED") {
    return apiError("Cannot delete a quotation already converted to an invoice.", 409);
  }

  await prisma.quotation.delete({ where: { id } });
  await logAudit({
    actorId: auth.user.id,
    actorName: auth.user.name,
    actorRole: auth.user.role,
    action: "QUOTATION_DELETED",
    entityType: "QUOTATION",
    entityId: id,
    details: { quoteNumber: existing.quoteNumber },
    ipAddress: getClientIp(req),
  });
  return apiJson({ success: true });
}
