import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePermission("quotations.view");
  if (auth.errorResponse) return auth.errorResponse;

  const templates = await prisma.quotationTemplate.findMany({
    orderBy: { name: "asc" },
  });
  return apiJson({ templates });
}

const itemSchema = z.object({
  serviceName: z.string().trim().min(2).max(160),
  deliverables: z.string().trim().max(500).optional().default(""),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative(),
});

const createSchema = z.object({
  name: z.string().trim().min(2).max(140),
  category: z.string().trim().min(2).max(60).default("SEO"),
  defaultTitle: z.string().trim().min(2).max(200),
  items: z.array(itemSchema).min(1, "Add at least one package line item."),
  scopeNotes: z.string().trim().max(1000).optional(),
  termsAndConditions: z.string().trim().max(1500).optional(),
});

export async function POST(req: Request) {
  const auth = await requirePermission("quotations.manage");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid template.", 400);

    const created = await prisma.quotationTemplate.create({
      data: {
        name: parsed.data.name,
        category: parsed.data.category,
        defaultTitle: parsed.data.defaultTitle,
        itemsJson: JSON.stringify(parsed.data.items),
        scopeNotes: parsed.data.scopeNotes || null,
        termsAndConditions: parsed.data.termsAndConditions || null,
        isActive: true,
      },
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "QUOTATION_TEMPLATE_CREATED",
      entityType: "QUOTATION_TEMPLATE",
      entityId: created.id,
      details: { name: created.name },
      ipAddress: getClientIp(req),
    });

    return apiJson({ template: created }, 201);
  } catch {
    return apiError("A template with that name already exists.", 409);
  }
}
