import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePermission("admin.settings");
  if (auth.errorResponse) return auth.errorResponse;

  const settings = await prisma.companySettings.findUnique({ where: { id: "default" } });
  return apiJson({
    settings,
    envStatus: {
      metaCloudConfigured: Boolean(process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID && process.env.WHATSAPP_CLOUD_ACCESS_TOKEN),
      twilioConfigured: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_WHATSAPP_NUMBER),
      smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
    },
  });
}

const patchSchema = z.object({
  companyName: z.string().trim().min(2).max(120).optional(),
  tagline: z.string().trim().max(160).optional(),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().min(8).max(30).optional(),
  whatsappNumber: z.string().trim().min(8).max(30).optional(),
  address: z.string().trim().max(400).optional(),
  website: z.string().trim().max(200).optional(),
  gstin: z.string().trim().max(25).optional(),
  pan: z.string().trim().max(20).optional(),
  bankName: z.string().trim().max(100).optional(),
  bankAccountNumber: z.string().trim().max(40).optional(),
  bankIfsc: z.string().trim().max(20).optional(),
  upiId: z.string().trim().max(100).optional(),
  invoicePrefix: z.string().trim().max(25).optional(),
  defaultGstRate: z.number().min(0).max(28).optional(),
  officeStartTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  officeEndTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  gracePeriodMins: z.number().int().min(0).max(120).optional(),
  halfDayHours: z.number().min(1).max(8).optional(),
  fullDayHours: z.number().min(4).max(14).optional(),
  weeklyOffDays: z.array(z.number().int().min(0).max(6)).optional(),
  alternateSaturdayOff: z.boolean().optional(),
  annualCL: z.number().int().min(0).max(60).optional(),
  annualSL: z.number().int().min(0).max(60).optional(),
  annualEL: z.number().int().min(0).max(60).optional(),
  annualWFH: z.number().int().min(0).max(100).optional(),
  whatsappProvider: z.enum(["SIMULATION", "META_CLOUD", "TWILIO"]).optional(),
  whatsappAutoEnabled: z.boolean().optional(),
});

export async function PATCH(req: Request) {
  const auth = await requirePermission("admin.settings");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid settings payload.", 400);

    const d = parsed.data;
    const data: Record<string, unknown> = { ...d };
    if (d.weeklyOffDays !== undefined) {
      data.weeklyOffDaysJson = JSON.stringify(d.weeklyOffDays);
      delete data.weeklyOffDays;
    }

    const updated = await prisma.companySettings.upsert({
      where: { id: "default" },
      update: data,
      create: { id: "default", ...data },
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "SETTINGS_UPDATED",
      entityType: "COMPANY_SETTINGS",
      entityId: "default",
      details: { fields: Object.keys(data) },
      ipAddress: getClientIp(req),
    });

    return apiJson({ settings: updated });
  } catch (err) {
    console.error("[Settings PATCH Error]:", err);
    return apiError("Failed to update settings.", 500);
  }
}
