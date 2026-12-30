import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, getPermissionsForRole, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { syncOverdueInvoices } from "@/lib/whatsapp";
import { isValidDateKey } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requirePermission("invoices.view");
  if (auth.errorResponse) return auth.errorResponse;

  await syncOverdueInvoices();
  const perms = await getPermissionsForRole(auth.user.role);

  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const clientId = url.searchParams.get("clientId");
  const month = url.searchParams.get("month");
  const service = url.searchParams.get("service")?.trim().toLowerCase();
  const search = url.searchParams.get("search")?.trim().toLowerCase();

  const invoices = await prisma.invoice.findMany({
    where: {
      ...(status && status !== "ALL" ? { status } : {}),
      ...(clientId ? { clientId } : {}),
      ...(month && month !== "ALL" ? { issueDate: { startsWith: `${month}-` } } : {}),
    },
    include: {
      client: { select: { id: true, clientCode: true, name: true, contactPerson: true, phone: true, whatsappNumber: true, email: true, gstin: true } },
      items: true,
      payments: { orderBy: { paymentDate: "desc" } },
    },
    orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
  });

  const filtered = invoices.filter((i) => {
    if (service && service !== "all") {
      if (!i.items.some((it) => it.description.toLowerCase().includes(service))) return false;
    }
    if (search) {
      return (
        i.invoiceNumber.toLowerCase().includes(search) ||
        i.client.name.toLowerCase().includes(search) ||
        (i.client.contactPerson || "").toLowerCase().includes(search)
      );
    }
    return true;
  });

  const summary = {
    totalBilled: Math.round(invoices.filter((i) => !["DRAFT", "CANCELLED"].includes(i.status)).reduce((s, i) => s + i.totalAmount, 0)),
    totalCollected: Math.round(invoices.filter((i) => i.status !== "CANCELLED").reduce((s, i) => s + i.paidAmount, 0)),
    totalPending: Math.round(invoices.filter((i) => ["SENT", "PARTIAL", "OVERDUE"].includes(i.status)).reduce((s, i) => s + i.balanceDue, 0)),
    overdueAmount: Math.round(invoices.filter((i) => i.status === "OVERDUE").reduce((s, i) => s + i.balanceDue, 0)),
    overdueCount: invoices.filter((i) => i.status === "OVERDUE").length,
  };

  return apiJson({
    invoices: filtered,
    summary,
    canManage: perms["invoices.manage"],
    canRecordPayment: perms["payments.record"],
    canSendWhatsApp: perms["whatsapp.send"],
  });
}

const createSchema = z.object({
  clientId: z.string().min(1),
  issueDate: z.string().refine(isValidDateKey, "Invalid issue date."),
  dueDate: z.string().refine(isValidDateKey, "Invalid due date."),
  discount: z.number().nonnegative().default(0),
  gstRate: z.number().min(0).max(28).default(0),
  status: z.enum(["DRAFT", "SENT"]).default("SENT"),
  notes: z.string().trim().max(800).optional(),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(2).max(200),
        quantity: z.number().positive(),
        unitPrice: z.number().nonnegative(),
      })
    )
    .min(1, "Add at least one line item."),
  paidNow: z
    .object({
      amount: z.number().positive(),
      method: z.enum(["UPI", "NEFT_RTGS", "BANK_TRANSFER", "CARD", "CASH", "CHEQUE"]).default("UPI"),
      paymentDate: z.string().refine(isValidDateKey).optional(),
      referenceNumber: z.string().trim().max(100).optional(),
    })
    .optional(),
});

export async function POST(req: Request) {
  const auth = await requirePermission("invoices.manage");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid invoice data.", 400);

    const d = parsed.data;
    const { invoice, invoiceNumber, clientName, totalAmount } = await prisma.$transaction(async (tx) => {
      const client = await tx.client.findUnique({ where: { id: d.clientId } });
      if (!client) throw { status: 404, message: "Client not found." };

      const settings = await tx.companySettings.findUnique({ where: { id: "default" } });
      const prefix = settings?.invoicePrefix || "IDM/2026-27/";
      let seq = (await tx.invoice.count()) + 1;
      let nextNumber = `${prefix}${String(seq).padStart(3, "0")}`;
      while (await tx.invoice.findUnique({ where: { invoiceNumber: nextNumber } })) {
        seq += 1;
        nextNumber = `${prefix}${String(seq).padStart(3, "0")}`;
      }

      const computedItems = d.items.map((it) => ({
        description: it.description,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        amount: Math.round(it.quantity * it.unitPrice * 100) / 100,
      }));
      const subtotal = computedItems.reduce((s, it) => s + it.amount, 0);
      const taxable = Math.max(0, subtotal - d.discount);
      const gstAmount = Math.round(taxable * (d.gstRate / 100));
      const computedTotal = Math.round(taxable + gstAmount);

      const immediatePaid = d.paidNow ? Math.min(computedTotal, Math.round(d.paidNow.amount * 100) / 100) : 0;
      const balanceDue = Math.max(0, Math.round((computedTotal - immediatePaid) * 100) / 100);
      const finalStatus =
        immediatePaid > 0
          ? balanceDue <= 0.01
            ? "PAID"
            : "PARTIAL"
          : d.status;

      const created = await tx.invoice.create({
        data: {
          invoiceNumber: nextNumber,
          clientId: d.clientId,
          issueDate: d.issueDate,
          dueDate: d.dueDate,
          subtotal,
          discount: d.discount,
          gstRate: d.gstRate,
          gstAmount,
          totalAmount: computedTotal,
          paidAmount: immediatePaid,
          balanceDue,
          status: finalStatus,
          notes: d.notes || null,
          createdById: auth.user.id,
          items: { create: computedItems },
        },
        include: { client: true, items: true, payments: true },
      });

      if (d.paidNow && immediatePaid > 0) {
        let rSeq = (await tx.payment.count()) + 1;
        let receiptNumber = `IDM/RCP/2026-27/${String(rSeq).padStart(3, "0")}`;
        while (await tx.payment.findUnique({ where: { receiptNumber } })) {
          rSeq += 1;
          receiptNumber = `IDM/RCP/2026-27/${String(rSeq).padStart(3, "0")}`;
        }
        await tx.payment.create({
          data: {
            receiptNumber,
            invoiceId: created.id,
            amount: immediatePaid,
            paymentDate: d.paidNow.paymentDate || d.issueDate,
            method: d.paidNow.method,
            referenceNumber: d.paidNow.referenceNumber || null,
            notes: `Auto-created with invoice ${nextNumber}`,
            recordedById: auth.user.id,
          },
        });
      }

      return { invoice: created, invoiceNumber: nextNumber, clientName: client.name, totalAmount: computedTotal };
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "INVOICE_CREATED",
      entityType: "INVOICE",
      entityId: invoice.id,
      details: { invoiceNumber, client: clientName, totalAmount },
      ipAddress: getClientIp(req),
    });

    return apiJson({ invoice }, 201);
  } catch (err: unknown) {
    if (err && typeof err === "object" && "status" in err && "message" in err) {
      return apiError(String((err as { message: unknown }).message), Number((err as { status: unknown }).status));
    }
    console.error("[Invoice POST Error]:", err);
    return apiError("Failed to create invoice.", 500);
  }
}
