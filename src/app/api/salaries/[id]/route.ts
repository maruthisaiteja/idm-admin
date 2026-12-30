import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requireRole } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { getTodayISTKey } from "@/lib/time";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  baseSalary: z.number().nonnegative().optional(),
  paidAmount: z.number().nonnegative().optional(),
  paidDate: z.string().optional().nullable(),
  paymentMethod: z.enum(["UPI", "NEFT_RTGS", "BANK_TRANSFER", "CASH"]).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
  markPaid: z.boolean().optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(["ADMIN", "FOUNDER"]);
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const existing = await prisma.salaryRecord.findUnique({ where: { id }, include: { user: { select: { name: true } } } });
    if (!existing) return apiError("Salary record not found.", 404);

    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid update.", 400);
    const d = parsed.data;

    const baseSalary = d.baseSalary ?? existing.baseSalary;
    const paidAmount = d.markPaid ? baseSalary : (d.paidAmount ?? existing.paidAmount);
    const dueAmount = Math.max(0, Math.round((baseSalary - paidAmount) * 100) / 100);
    const status =
      baseSalary === 0
        ? "PENDING"
        : dueAmount <= 0.01
        ? "PAID"
        : paidAmount > 0
        ? "PARTIAL"
        : "PENDING";

    const updated = await prisma.salaryRecord.update({
      where: { id },
      data: {
        baseSalary,
        paidAmount,
        dueAmount,
        status,
        paidDate: d.markPaid ? (d.paidDate || getTodayISTKey()) : (d.paidDate !== undefined ? d.paidDate : existing.paidDate),
        paymentMethod: d.paymentMethod !== undefined ? d.paymentMethod : (d.markPaid ? "BANK_TRANSFER" : existing.paymentMethod),
        notes: d.notes !== undefined ? d.notes : existing.notes,
      },
    });

    if (d.baseSalary !== undefined && d.baseSalary > 0) {
      await prisma.user.update({ where: { id: existing.userId }, data: { monthlySalary: d.baseSalary } });
    }

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: d.markPaid ? "SALARY_MARKED_PAID" : "SALARY_UPDATED",
      entityType: "SALARY",
      entityId: id,
      details: { employee: existing.user.name, monthKey: existing.monthKey, baseSalary, paidAmount, status },
      ipAddress: getClientIp(req),
    });

    return apiJson({ record: updated });
  } catch (err) {
    console.error("[Salary PATCH Error]:", err);
    return apiError("Failed to update salary record.", 500);
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(["ADMIN", "FOUNDER"]);
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    await prisma.salaryRecord.delete({ where: { id } });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "SALARY_DELETED",
      entityType: "SALARY",
      entityId: id,
      ipAddress: getClientIp(req),
    });
    return apiJson({ success: true });
  } catch {
    return apiError("Salary record not found.", 404);
  }
}
