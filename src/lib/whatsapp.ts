import twilio from "twilio";
import { prisma } from "./prisma";
import { diffDaysKey, formatDateKey, formatINR, getTodayISTKey } from "./time";

export interface TemplateContext {
  client_name?: string;
  contact_person?: string;
  invoice_number?: string;
  amount_due?: string;
  total_amount?: string;
  due_date?: string;
  days_overdue?: string;
  renewal_date?: string;
  upi_id?: string;
  company_name?: string;
  company_phone?: string;
  bank_details?: string;
}

export function interpolateTemplate(body: string, ctx: TemplateContext): string {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, key: string) => {
    const k = key.toLowerCase() as keyof TemplateContext;
    return ctx[k] ?? "";
  });
}

export function normalizeIndianPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith("0") && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWaMeLink(phone: string, message: string): string {
  const normalized = normalizeIndianPhone(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export async function dispatchWhatsAppMessage(params: {
  clientId?: string | null;
  invoiceId?: string | null;
  ruleId?: string | null;
  templateId?: string | null;
  recipientPhone: string;
  recipientName: string;
  messageBody: string;
  sentById?: string | null;
}) {
  const settings = await prisma.companySettings.findUnique({ where: { id: "default" } });
  const provider = settings?.whatsappProvider || "SIMULATION";
  const normalizedPhone = normalizeIndianPhone(params.recipientPhone);
  const waMeUrl = buildWaMeLink(normalizedPhone, params.messageBody);

  let status: "SENT" | "SIMULATED" | "FAILED" = "SIMULATED";
  let externalMessageId: string | null = null;
  let errorMessage: string | null = null;
  let usedProvider = provider;

  try {
    if (
      provider === "META_CLOUD" &&
      process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID &&
      process.env.WHATSAPP_CLOUD_ACCESS_TOKEN
    ) {
      const resp = await fetch(
        `https://graph.facebook.com/v20.0/${process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.WHATSAPP_CLOUD_ACCESS_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: normalizedPhone,
            type: "text",
            text: { body: params.messageBody },
          }),
        }
      );
      const data = await resp.json();
      if (resp.ok && data?.messages?.[0]?.id) {
        status = "SENT";
        externalMessageId = data.messages[0].id;
      } else {
        status = "FAILED";
        errorMessage = data?.error?.message || "Meta WhatsApp Cloud API rejected the request.";
      }
    } else if (
      provider === "TWILIO" &&
      process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_WHATSAPP_NUMBER
    ) {
      const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
      const res = await client.messages.create({
        body: params.messageBody,
        from: `whatsapp:${process.env.TWILIO_WHATSAPP_NUMBER}`,
        to: `whatsapp:+${normalizedPhone}`,
      });
      status = "SENT";
      externalMessageId = res.sid;
    } else {
      usedProvider = "SIMULATION";
      status = "SIMULATED";
      externalMessageId = `sim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    }
  } catch (err) {
    status = "FAILED";
    errorMessage = err instanceof Error ? err.message : "Dispatch error";
  }

  const log = await prisma.whatsAppLog.create({
    data: {
      clientId: params.clientId ?? null,
      invoiceId: params.invoiceId ?? null,
      ruleId: params.ruleId ?? null,
      templateId: params.templateId ?? null,
      recipientPhone: `+${normalizedPhone}`,
      recipientName: params.recipientName,
      messageBody: params.messageBody,
      provider: usedProvider,
      status,
      externalMessageId,
      errorMessage,
      sentById: params.sentById ?? null,
    },
  });

  return { log, waMeUrl };
}

let lastOverdueSyncAt = 0;
const OVERDUE_SYNC_COOLDOWN_MS = 60_000;

/**
 * Marks past-due unpaid invoices as OVERDUE in DB.
 * Cooldown prevents redundant write queries on rapid dashboard/list reads.
 */
export async function syncOverdueInvoices(force = false): Promise<number> {
  const now = Date.now();
  if (!force && now - lastOverdueSyncAt < OVERDUE_SYNC_COOLDOWN_MS) {
    return 0;
  }
  const today = getTodayISTKey();
  const result = await prisma.invoice.updateMany({
    where: {
      status: "SENT",
      balanceDue: { gt: 0 },
      dueDate: { lt: today },
    },
    data: { status: "OVERDUE" },
  });
  lastOverdueSyncAt = now;
  return result.count;
}

/**
 * Evaluates all active WhatsApp automation rules against unpaid invoices and client renewals.
 * Idempotent per (ruleId, invoiceId/clientId, todayIST) so duplicate runs never spam clients.
 */
export async function runWhatsAppAutomationCycle(actorId?: string | null) {
  const today = getTodayISTKey();
  const overdueUpdated = await syncOverdueInvoices(true);

  const settings = await prisma.companySettings.findUnique({ where: { id: "default" } });
  const activeRules = await prisma.whatsAppRule.findMany({
    where: { isActive: true },
    include: { template: true },
  });

  const unpaidInvoices = await prisma.invoice.findMany({
    where: {
      status: { in: ["SENT", "PARTIAL", "OVERDUE"] },
      balanceDue: { gt: 0 },
    },
    include: { client: true },
  });

  const activeClients = await prisma.client.findMany({
    where: { status: "ACTIVE", nextRenewalDate: { not: null } },
  });

  // Fetch today's logs for idempotency check
  const startOfDayUtc = new Date(`${today}T00:00:00+05:30`);
  const todayLogs = await prisma.whatsAppLog.findMany({
    where: { sentAt: { gte: startOfDayUtc }, ruleId: { not: null } },
    select: { ruleId: true, invoiceId: true, clientId: true },
  });

  const sentSet = new Set(
    todayLogs.map((l) => `${l.ruleId}:${l.invoiceId ?? ""}:${l.clientId ?? ""}`)
  );

  let dispatched = 0;
  let skipped = 0;
  const results: Array<{ ruleName: string; clientName: string; invoiceNumber?: string; status: string }> = [];

  for (const rule of activeRules) {
    if (!rule.template?.isActive) continue;

    if (rule.triggerType === "RENEWAL_UPCOMING") {
      for (const client of activeClients) {
        if (!client.nextRenewalDate) continue;
        const daysUntilRenewal = diffDaysKey(today, client.nextRenewalDate);
        if (daysUntilRenewal !== Math.abs(rule.daysOffset)) continue;

        const key = `${rule.id}::${client.id}`;
        if (sentSet.has(key)) {
          skipped += 1;
          continue;
        }

        const phone = client.whatsappNumber || client.phone;
        if (!phone || normalizeIndianPhone(phone).length < 8) continue;

        const body = interpolateTemplate(rule.template.body, {
          client_name: client.name,
          contact_person: client.contactPerson || client.name,
          renewal_date: formatDateKey(client.nextRenewalDate),
          amount_due: formatINR(client.monthlyRetainer),
          company_name: settings?.companyName || "IDM Smart Tech",
          company_phone: settings?.phone || "+91 8519837818",
          upi_id: settings?.upiId || "",
        });

        const { log } = await dispatchWhatsAppMessage({
          clientId: client.id,
          ruleId: rule.id,
          templateId: rule.templateId,
          recipientPhone: phone,
          recipientName: client.contactPerson || client.name,
          messageBody: body,
          sentById: actorId ?? null,
        });
        sentSet.add(key);
        dispatched += 1;
        results.push({ ruleName: rule.name, clientName: client.name, status: log.status });
      }
    } else {
      for (const inv of unpaidInvoices) {
        const diff = diffDaysKey(inv.dueDate, today); // negative = before due, 0 = on due, positive = overdue
        let matches = false;
        if (rule.triggerType === "BEFORE_DUE" && diff === -Math.abs(rule.daysOffset)) matches = true;
        if (rule.triggerType === "ON_DUE" && diff === 0) matches = true;
        if (rule.triggerType === "AFTER_DUE" && diff === Math.abs(rule.daysOffset)) matches = true;

        if (!matches) continue;

        const key = `${rule.id}:${inv.id}:${inv.clientId}`;
        if (sentSet.has(key)) {
          skipped += 1;
          continue;
        }

        const phone = inv.client.whatsappNumber || inv.client.phone;
        if (!phone || normalizeIndianPhone(phone).length < 8) continue;

        const body = interpolateTemplate(rule.template.body, {
          client_name: inv.client.name,
          contact_person: inv.client.contactPerson || inv.client.name,
          invoice_number: inv.invoiceNumber,
          amount_due: formatINR(inv.balanceDue),
          total_amount: formatINR(inv.totalAmount),
          due_date: formatDateKey(inv.dueDate),
          days_overdue: String(Math.max(0, diff)),
          upi_id: settings?.upiId || "idmsmarttech@hdfcbank",
          company_name: settings?.companyName || "IDM Smart Tech",
          company_phone: settings?.phone || "+91 8519837818",
          bank_details: settings ? `${settings.bankName} A/c ${settings.bankAccountNumber} (IFSC: ${settings.bankIfsc})` : "",
        });

        const { log } = await dispatchWhatsAppMessage({
          clientId: inv.clientId,
          invoiceId: inv.id,
          ruleId: rule.id,
          templateId: rule.templateId,
          recipientPhone: phone,
          recipientName: inv.client.contactPerson || inv.client.name,
          messageBody: body,
          sentById: actorId ?? null,
        });
        sentSet.add(key);
        dispatched += 1;
        results.push({
          ruleName: rule.name,
          clientName: inv.client.name,
          invoiceNumber: inv.invoiceNumber,
          status: log.status,
        });
      }
    }

    await prisma.whatsAppRule.update({
      where: { id: rule.id },
      data: { lastRunAt: new Date() },
    });
  }

  return { today, overdueUpdated, dispatched, skipped, rulesEvaluated: activeRules.length, results };
}
