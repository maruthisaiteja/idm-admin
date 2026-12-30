import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePermission("whatsapp.view");
  if (auth.errorResponse) return auth.errorResponse;

  const rules = await prisma.whatsAppRule.findMany({
    include: { template: { select: { id: true, name: true, category: true, isActive: true } } },
    orderBy: [{ triggerType: "asc" }, { daysOffset: "asc" }],
  });
  return apiJson({ rules });
}

const createSchema = z.object({
  name: z.string().trim().min(3).max(120),
  triggerType: z.enum(["BEFORE_DUE", "ON_DUE", "AFTER_DUE", "RENEWAL_UPCOMING"]),
  daysOffset: z.number().int().min(-60).max(90),
  templateId: z.string().min(1),
  isActive: z.boolean().default(true),
});

export async function POST(req: Request) {
  const auth = await requirePermission("whatsapp.automations");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid rule.", 400);

    const rule = await prisma.whatsAppRule.create({
      data: parsed.data,
      include: { template: { select: { id: true, name: true, category: true } } },
    });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "WHATSAPP_RULE_CREATED",
      entityType: "WHATSAPP_RULE",
      entityId: rule.id,
      details: parsed.data,
      ipAddress: getClientIp(req),
    });
    return apiJson({ rule }, 201);
  } catch {
    return apiError("Failed to create automation rule.", 500);
  }
}
