import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("invoices.view");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  const [invoice, company] = await Promise.all([
    prisma.invoice.findUnique({
      where: { id },
      include: {
        client: true,
        items: true,
        payments: {
          include: { recordedBy: { select: { name: true } } },
          orderBy: { paymentDate: "desc" },
        },
        whatsappLogs: { orderBy: { sentAt: "desc" }, take: 10 },
      },
    }),
    prisma.companySettings.findUnique({ where: { id: "default" } }),
  ]);

  if (!invoice) return apiError("Invoice not found.", 404);
  return apiJson({ invoice, company });
}

const patchSchema = z.object({
  status: z.enum(["DRAFT", "SENT", "CANCELLED"]).optional(),
  notes: z.string().trim().max(800).optional().nullable(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("invoices.manage");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return apiError("Invalid invoice update.", 400);

    const existing = await prisma.invoice.findUnique({ where: { id } });
    if (!existing) return apiError("Invoice not found.", 404);
    if (existing.status === "PAID" && parsed.data.status === "CANCELLED") {
      return apiError("Paid invoices cannot be cancelled.", 400);
    }

    const updated = await prisma.invoice.update({ where: { id }, data: parsed.data });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "INVOICE_UPDATED",
      entityType: "INVOICE",
      entityId: id,
      details: parsed.data,
      ipAddress: getClientIp(req),
    });

    return apiJson({ invoice: updated });
  } catch {
    return apiError("Failed to update invoice.", 500);
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("invoices.manage");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  const existing = await prisma.invoice.findUnique({ where: { id } });
  if (!existing) return apiError("Invoice not found.", 404);
  if (existing.paidAmount > 0 || !["DRAFT", "CANCELLED"].includes(existing.status)) {
    return apiError("Only unpaid DRAFT or CANCELLED invoices can be deleted.", 400);
  }

  await prisma.invoice.delete({ where: { id } });
  await logAudit({
    actorId: auth.user.id,
    actorName: auth.user.name,
    actorRole: auth.user.role,
    action: "INVOICE_DELETED",
    entityType: "INVOICE",
    entityId: id,
    details: { invoiceNumber: existing.invoiceNumber },
    ipAddress: getClientIp(req),
  });
  return apiJson({ success: true });
}
