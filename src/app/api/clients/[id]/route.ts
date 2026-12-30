import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { isValidDateKey } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("clients.view");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      accountManager: { select: { id: true, name: true, designation: true, avatarUrl: true } },
      invoices: {
        include: { payments: true },
        orderBy: { issueDate: "desc" },
      },
      whatsappLogs: {
        orderBy: { sentAt: "desc" },
        take: 15,
      },
    },
  });

  if (!client) return apiError("Client not found.", 404);
  return apiJson({ client });
}

const patchSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  contactPerson: z.string().trim().max(100).optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal("")),
  phone: z.string().trim().min(8).max(25).optional(),
  whatsappNumber: z.string().trim().max(25).optional().nullable(),
  category: z.string().trim().max(60).optional(),
  location: z.string().trim().max(120).optional().nullable(),
  gstin: z.string().trim().max(20).optional().nullable(),
  services: z.array(z.string()).optional(),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "ONE_TIME"]).optional(),
  monthlyRetainer: z.number().nonnegative().optional(),
  status: z.enum(["ACTIVE", "PAUSED", "CHURNED"]).optional(),
  accountManagerId: z.string().optional().nullable(),
  nextRenewalDate: z.string().refine(isValidDateKey).optional().nullable().or(z.literal("")),
  notes: z.string().trim().max(600).optional().nullable(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("clients.manage");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid client update.", 400);

    const d = parsed.data;
    const data: Record<string, unknown> = { ...d };
    if (d.services !== undefined) {
      data.servicesJson = JSON.stringify(d.services);
      delete data.services;
    }
    if (d.email === "") data.email = null;
    if (d.nextRenewalDate === "") data.nextRenewalDate = null;

    const updated = await prisma.client.update({ where: { id }, data });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "CLIENT_UPDATED",
      entityType: "CLIENT",
      entityId: id,
      details: { name: updated.name, status: updated.status },
      ipAddress: getClientIp(req),
    });
    return apiJson({ client: updated });
  } catch {
    return apiError("Client not found or update failed.", 404);
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("clients.manage");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const invoiceCount = await prisma.invoice.count({ where: { clientId: id } });
    if (invoiceCount > 0) {
      await prisma.client.update({ where: { id }, data: { status: "CHURNED" } });
      await logAudit({
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorRole: auth.user.role,
        action: "CLIENT_ARCHIVED",
        entityType: "CLIENT",
        entityId: id,
        details: { reason: "HAS_INVOICES" },
        ipAddress: getClientIp(req),
      });
      return apiJson({ archived: true, message: "Client has invoices, so it was marked CHURNED to preserve accounting records." });
    }

    await prisma.client.delete({ where: { id } });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "CLIENT_DELETED",
      entityType: "CLIENT",
      entityId: id,
      ipAddress: getClientIp(req),
    });
    return apiJson({ deleted: true });
  } catch {
    return apiError("Failed to delete client.", 400);
  }
}
