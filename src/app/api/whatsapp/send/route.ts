import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, checkRateLimit, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { dispatchWhatsAppMessage, interpolateTemplate, normalizeIndianPhone } from "@/lib/whatsapp";
import { diffDaysKey, formatDateKey, formatINR, getTodayISTKey } from "@/lib/time";

export const dynamic = "force-dynamic";

const sendSchema = z.object({
  invoiceIds: z.array(z.string()).optional(),
  clientId: z.string().optional(),
  templateId: z.string().optional(),
  customMessage: z.string().trim().min(5).max(1500).optional(),
});

export async function POST(req: Request) {
  const auth = await requirePermission("whatsapp.send");
  if (auth.errorResponse) return auth.errorResponse;

  const rl = checkRateLimit(`wa:${auth.user.id}`, 30, 5 * 60 * 1000);
  if (!rl.allowed) {
    return apiError(`Rate limit reached. Try again in ${rl.retryAfterSec}s.`, 429);
  }

  try {
    const parsed = sendSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid send request.", 400);

    const { invoiceIds, clientId, templateId, customMessage } = parsed.data;
    const settings = await prisma.companySettings.findUnique({ where: { id: "default" } });
    const template = templateId ? await prisma.whatsAppTemplate.findUnique({ where: { id: templateId } }) : null;
    const today = getTodayISTKey();

    if (invoiceIds && invoiceIds.length > 0) {
      const invoices = await prisma.invoice.findMany({
        where: { id: { in: invoiceIds } },
        include: { client: true },
      });

      const results = [];
      for (const inv of invoices) {
        const phone = inv.client.whatsappNumber || inv.client.phone;
        if (!phone || normalizeIndianPhone(phone).length < 8) continue;
        const diff = diffDaysKey(inv.dueDate, today);
        const body =
          customMessage ||
          interpolateTemplate(
            template?.body ||
              "Hello {{contact_person}}, reminder from {{company_name}} regarding invoice {{invoice_number}} for {{amount_due}} due on {{due_date}}. UPI: {{upi_id}}",
            {
              client_name: inv.client.name,
              contact_person: inv.client.contactPerson || inv.client.name,
              invoice_number: inv.invoiceNumber,
              amount_due: formatINR(inv.balanceDue || inv.totalAmount),
              total_amount: formatINR(inv.totalAmount),
              due_date: formatDateKey(inv.dueDate),
              days_overdue: String(Math.max(0, diff)),
              upi_id: settings?.upiId || "idmsmarttech@hdfcbank",
              company_name: settings?.companyName || "IDM Smart Tech",
              company_phone: settings?.phone || "+91 8519837818",
              bank_details: settings ? `${settings.bankName} A/c ${settings.bankAccountNumber} (IFSC: ${settings.bankIfsc})` : "",
            }
          );

        const res = await dispatchWhatsAppMessage({
          clientId: inv.clientId,
          invoiceId: inv.id,
          templateId: template?.id ?? null,
          recipientPhone: phone,
          recipientName: inv.client.contactPerson || inv.client.name,
          messageBody: body,
          sentById: auth.user.id,
        });
        results.push({ invoiceId: inv.id, invoiceNumber: inv.invoiceNumber, clientName: inv.client.name, ...res });
      }

      await logAudit({
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorRole: auth.user.role,
        action: "WHATSAPP_REMINDERS_SENT",
        entityType: "WHATSAPP",
        details: { count: results.length, template: template?.name || "Custom" },
        ipAddress: getClientIp(req),
      });

      return apiJson({ count: results.length, results });
    }

    if (clientId) {
      const client = await prisma.client.findUnique({ where: { id: clientId } });
      if (!client) return apiError("Client not found.", 404);
      const phone = client.whatsappNumber || client.phone;
      if (!phone || normalizeIndianPhone(phone).length < 8) {
        return apiError("Client does not have a valid WhatsApp phone number.", 400);
      }
      const body =
        customMessage ||
        interpolateTemplate(template?.body || "Hello {{contact_person}}, greetings from {{company_name}}!", {
          client_name: client.name,
          contact_person: client.contactPerson || client.name,
          company_name: settings?.companyName || "IDM Smart Tech",
          company_phone: settings?.phone || "+91 8519837818",
          amount_due: formatINR(client.monthlyRetainer),
          renewal_date: formatDateKey(client.nextRenewalDate),
        });
      const res = await dispatchWhatsAppMessage({
        clientId: client.id,
        templateId: template?.id ?? null,
        recipientPhone: phone,
        recipientName: client.contactPerson || client.name,
        messageBody: body,
        sentById: auth.user.id,
      });

      await logAudit({
        actorId: auth.user.id,
        actorName: auth.user.name,
        actorRole: auth.user.role,
        action: "WHATSAPP_MESSAGE_SENT",
        entityType: "WHATSAPP",
        entityId: res.log.id,
        details: { client: client.name },
        ipAddress: getClientIp(req),
      });

      return apiJson({ count: 1, results: [res] });
    }

    return apiError("Select at least one invoice or client.", 400);
  } catch (err) {
    console.error("[WhatsApp Send Error]:", err);
    return apiError("Failed to dispatch WhatsApp message.", 500);
  }
}
