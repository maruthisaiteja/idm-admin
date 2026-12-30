import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, getPermissionsForRole, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { isValidDateKey } from "@/lib/time";
import { syncOverdueInvoices } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requirePermission("invoices.view");
  if (auth.errorResponse) return auth.errorResponse;

  await syncOverdueInvoices();
  const perms = await getPermissionsForRole(auth.user.role);
  const url = new URL(req.url);
  const month = url.searchParams.get("month") || "ALL";
  const method = url.searchParams.get("method") || "ALL";
  const search = url.searchParams.get("search")?.trim().toLowerCase() || "";

  const [allPayments, pendingInvoices] = await Promise.all([
    prisma.payment.findMany({
      where: {
        ...(month !== "ALL" ? { paymentDate: { startsWith: `${month}-` } } : {}),
        ...(method !== "ALL" ? { method } : {}),
      },
      include: {
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
            issueDate: true,
            dueDate: true,
            totalAmount: true,
            paidAmount: true,
            balanceDue: true,
            status: true,
            items: { select: { description: true }, take: 1 },
            client: { select: { id: true, clientCode: true, name: true, phone: true } },
          },
        },
        recordedBy: { select: { name: true, empCode: true } },
      },
      orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
    }),
    prisma.invoice.findMany({
      where: {
        status: { in: ["SENT", "PARTIAL", "OVERDUE"] },
        balanceDue: { gt: 0 },
        ...(month !== "ALL" ? { issueDate: { startsWith: `${month}-` } } : {}),
      },
      include: {
        client: { select: { id: true, clientCode: true, name: true, phone: true } },
        items: { select: { description: true }, take: 1 },
      },
      orderBy: [{ dueDate: "asc" }],
    }),
  ]);

  const filteredPayments = search
    ? allPayments.filter(
        (p) =>
          (p.receiptNumber || "").toLowerCase().includes(search) ||
          p.invoice.invoiceNumber.toLowerCase().includes(search) ||
          p.invoice.client.name.toLowerCase().includes(search) ||
          (p.referenceNumber || "").toLowerCase().includes(search)
      )
    : allPayments;

  const byMethodMap = new Map<string, { method: string; count: number; amount: number }>();
  for (const p of filteredPayments) {
    const cur = byMethodMap.get(p.method) || { method: p.method, count: 0, amount: 0 };
    cur.count += 1;
    cur.amount += p.amount;
    byMethodMap.set(p.method, cur);
  }

  return apiJson({
    payments: filteredPayments,
    pendingReceivables: pendingInvoices,
    canRecord: perms["payments.record"],
    summary: {
      totalCollected: Math.round(filteredPayments.reduce((s, p) => s + p.amount, 0)),
      paymentsCount: filteredPayments.length,
      pendingBalance: Math.round(pendingInvoices.reduce((s, i) => s + i.balanceDue, 0)),
      pendingCount: pendingInvoices.length,
      byMethod: Array.from(byMethodMap.values()),
    },
  });
}

const createPaymentSchema = z.object({
  invoiceId: z.string().min(1, "Select an invoice."),
  amount: z.number().positive("Amount must be greater than zero."),
  paymentDate: z.string().refine(isValidDateKey, "Select a valid payment date."),
  method: z.enum(["UPI", "NEFT_RTGS", "BANK_TRANSFER", "CARD", "CASH", "CHEQUE"]).default("UPI"),
  referenceNumber: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(400).optional(),
});

export async function POST(req: Request) {
  const auth = await requirePermission("payments.record");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = createPaymentSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid payment data.", 400);

    const d = parsed.data;
    const result = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({ where: { id: d.invoiceId }, include: { client: true } });
      if (!invoice) throw { status: 404, message: "Invoice not found." };
      if (invoice.status === "CANCELLED") throw { status: 400, message: "Cannot record payment on a cancelled invoice." };
      if (d.amount > invoice.balanceDue + 0.01) {
        throw { status: 400, message: `Amount exceeds remaining balance due (${invoice.balanceDue}).` };
      }

      let seq = (await tx.payment.count()) + 1;
      let receiptNumber = `IDM/RCP/2026-27/${String(seq).padStart(3, "0")}`;
      while (await tx.payment.findUnique({ where: { receiptNumber } })) {
        seq += 1;
        receiptNumber = `IDM/RCP/2026-27/${String(seq).padStart(3, "0")}`;
      }

      const payment = await tx.payment.create({
        data: {
          receiptNumber,
          invoiceId: invoice.id,
          amount: Math.round(d.amount * 100) / 100,
          paymentDate: d.paymentDate,
          method: d.method,
          referenceNumber: d.referenceNumber || null,
          notes: d.notes || null,
          recordedById: auth.user.id,
        },
      });

      const newPaid = Math.round((invoice.paidAmount + payment.amount) * 100) / 100;
      const newBalance = Math.max(0, Math.round((invoice.totalAmount - newPaid) * 100) / 100);
      const newStatus = newBalance <= 0.01 ? "PAID" : "PARTIAL";

      const updatedInvoice = await tx.invoice.update({
        where: { id: invoice.id },
        data: { paidAmount: newPaid, balanceDue: newBalance, status: newStatus },
      });

      return { payment, invoice: updatedInvoice, clientName: invoice.client.name, invoiceNumber: invoice.invoiceNumber, receiptNumber, newStatus };
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "PAYMENT_RECORDED",
      entityType: "PAYMENT",
      entityId: result.payment.id,
      details: {
        receiptNumber: result.receiptNumber,
        invoiceNumber: result.invoiceNumber,
        client: result.clientName,
        amount: result.payment.amount,
        newStatus: result.newStatus,
      },
      ipAddress: getClientIp(req),
    });

    return apiJson({ payment: result.payment, invoice: result.invoice }, 201);
  } catch (err: unknown) {
    if (err && typeof err === "object" && "status" in err && "message" in err) {
      return apiError(String((err as { message: unknown }).message), Number((err as { status: unknown }).status));
    }
    console.error("[Payments POST Error]:", err);
    return apiError("Failed to record payment.", 500);
  }
}
