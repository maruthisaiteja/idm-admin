import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requireRole } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  status: z.enum(["PAID", "DUE"]).optional(),
  amount: z.number().positive().optional(),
  title: z.string().trim().min(2).max(140).optional(),
  notes: z.string().trim().max(400).optional().nullable(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(["ADMIN", "FOUNDER"]);
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return apiError("Invalid update.", 400);
    const expense = await prisma.officeExpense.update({ where: { id }, data: parsed.data });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "EXPENSE_UPDATED",
      entityType: "OFFICE_EXPENSE",
      entityId: id,
      details: parsed.data,
      ipAddress: getClientIp(req),
    });
    return apiJson({ expense });
  } catch {
    return apiError("Expense not found.", 404);
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(["ADMIN", "FOUNDER"]);
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    await prisma.officeExpense.delete({ where: { id } });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "EXPENSE_DELETED",
      entityType: "OFFICE_EXPENSE",
      entityId: id,
      ipAddress: getClientIp(req),
    });
    return apiJson({ success: true });
  } catch {
    return apiError("Expense not found.", 404);
  }
}
