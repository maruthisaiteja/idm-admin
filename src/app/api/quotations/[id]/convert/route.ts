import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { addDaysToKey, getTodayISTKey } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission("quotations.manage");
  if (auth.errorResponse) return auth.errorResponse;
  const { id } = await context.params;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const quotation = await tx.quotation.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!quotation) throw { status: 404, message: "Quotation not found." };
      if (quotation.status === "CONVERTED" && quotation.convertedInvoiceId) {
        throw { status: 409, message: "This quotation has already been converted to an invoice." };
      }

      let targetClientId = quotation.clientId;
      if (!targetClientId) {
        let cSeq = (await tx.client.count()) + 1;
        let clientCode = `CL-${String(cSeq).padStart(3, "0")}`;
        while (await tx.client.findUnique({ where: { clientCode } })) {
          cSeq += 1;
          clientCode = `CL-${String(cSeq).padStart(3, "0")}`;
        }
        const newClient = await tx.client.create({
          data: {
            clientCode,
            name: quotation.prospectName,
            phone: quotation.prospectPhone || "Pending",
            whatsappNumber: quotation.prospectPhone || null,
            email: quotation.prospectEmail || null,
            location: quotation.prospectLocation || "Hyderabad",
            category: "Retail & Commerce",
            servicesJson: JSON.stringify(quotation.items.map((i) => i.serviceName)),
            billingCycle: "MONTHLY",
            monthlyRetainer: quotation.subtotal,
            status: "ACTIVE",
            accountManagerId: auth.user.id,
          },
        });
        targetClientId = newClient.id;
      }

      const settings = await tx.companySettings.findUnique({ where: { id: "default" } });
      const prefix = settings?.invoicePrefix || "IDM/2026-27/";
      let seq = (await tx.invoice.count()) + 1;
      let invoiceNumber = `${prefix}${String(seq).padStart(3, "0")}`;
      while (await tx.invoice.findUnique({ where: { invoiceNumber } })) {
        seq += 1;
        invoiceNumber = `${prefix}${String(seq).padStart(3, "0")}`;
      }

      const today = getTodayISTKey();
      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber,
          clientId: targetClientId,
          issueDate: today,
          dueDate: addDaysToKey(today, 15),
          subtotal: quotation.subtotal,
          discount: quotation.discount,
          gstRate: quotation.gstRate,
          gstAmount: quotation.gstAmount,
          totalAmount: quotation.totalAmount,
          paidAmount: 0,
          balanceDue: quotation.totalAmount,
          status: "SENT",
          notes: `Converted from quotation ${quotation.quoteNumber}: ${quotation.title}`,
          createdById: auth.user.id,
          items: {
            create: quotation.items.map((it) => ({
              description: it.serviceName + (it.deliverables ? ` — ${it.deliverables.slice(0, 80)}` : ""),
              quantity: it.quantity,
              unitPrice: it.unitPrice,
              amount: it.amount,
            })),
          },
        },
        include: { client: true, items: true },
      });

      await tx.quotation.update({
        where: { id },
        data: {
          clientId: targetClientId,
          status: "CONVERTED",
          convertedInvoiceId: invoice.id,
        },
      });

      return { invoice, quoteNumber: quotation.quoteNumber, invoiceNumber };
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "QUOTATION_CONVERTED_TO_INVOICE",
      entityType: "QUOTATION",
      entityId: id,
      details: { quoteNumber: result.quoteNumber, invoiceNumber: result.invoiceNumber },
      ipAddress: getClientIp(req),
    });

    return apiJson({ invoice: result.invoice, message: `Converted to invoice ${result.invoiceNumber}` }, 201);
  } catch (err: unknown) {
    if (err && typeof err === "object" && "status" in err && "message" in err) {
      return apiError(String((err as { message: unknown }).message), Number((err as { status: unknown }).status));
    }
    console.error("[Quotation Convert Error]:", err);
    return apiError("Failed to convert quotation to invoice.", 500);
  }
}
