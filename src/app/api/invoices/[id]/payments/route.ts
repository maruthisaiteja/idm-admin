import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { isValidDateKey } from "@/lib/time";

export const dynamic = "force-dynamic";

const paymentSchema = z.object({
  amount: z.number().positive("Payment amount must be greater than zero."),
  paymentDate: z.string().refine(isValidDateKey, "Invalid payment date."),
  method: z.enum(["UPI", "NEFT_RTGS", "BANK_TRANSFER", "CARD", "CASH", "CHEQUE"]).default("UPI"),
  referenceNumber: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(400).optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("payments.record");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const parsed = paymentSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid payment data.", 400);

    const result = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({ where: { id }, include: { client: true } });
      if (!invoice) throw { status: 404, message: "Invoice not found." };
      if (invoice.status === "CANCELLED") throw { status: 400, message: "Cannot record payment on a cancelled invoice." };
      if (parsed.data.amount > invoice.balanceDue + 0.01) {
        throw { status: 400, message: `Payment amount exceeds balance due (${invoice.balanceDue}).` };
      }

      let rSeq = (await tx.payment.count()) + 1;
      let receiptNumber = `IDM/RCP/2026-27/${String(rSeq).padStart(3, "0")}`;
      while (await tx.payment.findUnique({ where: { receiptNumber } })) {
        rSeq += 1;
        receiptNumber = `IDM/RCP/2026-27/${String(rSeq).padStart(3, "0")}`;
      }

      const payment = await tx.payment.create({
        data: {
          receiptNumber,
          invoiceId: id,
          amount: Math.round(parsed.data.amount * 100) / 100,
          paymentDate: parsed.data.paymentDate,
          method: parsed.data.method,
          referenceNumber: parsed.data.referenceNumber || null,
          notes: parsed.data.notes || null,
          recordedById: auth.user.id,
        },
      });

      const newPaid = Math.round((invoice.paidAmount + payment.amount) * 100) / 100;
      const newBalance = Math.max(0, Math.round((invoice.totalAmount - newPaid) * 100) / 100);
      const newStatus = newBalance <= 0.01 ? "PAID" : "PARTIAL";

      const updatedInvoice = await tx.invoice.update({
        where: { id },
        data: {
          paidAmount: newPaid,
          balanceDue: newBalance,
          status: newStatus,
        },
        include: { payments: { orderBy: { paymentDate: "desc" } }, client: true, items: true },
      });

      return { payment, updatedInvoice, invoiceNumber: invoice.invoiceNumber, clientName: invoice.client.name, newStatus };
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "PAYMENT_RECORDED",
      entityType: "PAYMENT",
      entityId: result.payment.id,
      details: {
        invoiceNumber: result.invoiceNumber,
        client: result.clientName,
        amount: result.payment.amount,
        method: result.payment.method,
        newStatus: result.newStatus,
      },
      ipAddress: getClientIp(req),
    });

    return apiJson({ payment: result.payment, invoice: result.updatedInvoice }, 201);
  } catch (err: unknown) {
    if (err && typeof err === "object" && "status" in err && "message" in err) {
      return apiError(String((err as { message: unknown }).message), Number((err as { status: unknown }).status));
    }
    console.error("[Payment POST Error]:", err);
    return apiError("Failed to record payment.", 500);
  }
}
