import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePermission("whatsapp.view");
  if (auth.errorResponse) return auth.errorResponse;

  const templates = await prisma.whatsAppTemplate.findMany({ orderBy: { createdAt: "desc" } });
  return apiJson({ templates });
}

const createSchema = z.object({
  name: z.string().trim().min(3).max(120),
  category: z.enum(["PAYMENT_REMINDER", "OVERDUE_ALERT", "RENEWAL", "RECEIPT", "GENERAL"]).default("PAYMENT_REMINDER"),
  body: z.string().trim().min(10).max(1500),
});

function extractVariables(body: string): string[] {
  const found = new Set<string>();
  const regex = /\{\{\s*([a-z_]+)\s*\}\}/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(body)) !== null) {
    found.add(match[1].toLowerCase());
  }
  return Array.from(found);
}

export async function POST(req: Request) {
  const auth = await requirePermission("whatsapp.automations");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid template.", 400);

    const vars = extractVariables(parsed.data.body);
    const created = await prisma.whatsAppTemplate.create({
      data: {
        name: parsed.data.name,
        category: parsed.data.category,
        body: parsed.data.body,
        variablesJson: JSON.stringify(vars),
        isActive: true,
      },
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "WHATSAPP_TEMPLATE_CREATED",
      entityType: "WHATSAPP_TEMPLATE",
      entityId: created.id,
      details: { name: created.name },
      ipAddress: getClientIp(req),
    });

    return apiJson({ template: created }, 201);
  } catch {
    return apiError("A template with that name may already exist.", 409);
  }
}
