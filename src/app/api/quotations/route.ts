import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, getPermissionsForRole, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { isValidDateKey } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requirePermission("quotations.view");
  if (auth.errorResponse) return auth.errorResponse;

  const perms = await getPermissionsForRole(auth.user.role);
  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const search = url.searchParams.get("search")?.trim().toLowerCase();

  const quotations = await prisma.quotation.findMany({
    where: status && status !== "ALL" ? { status } : undefined,
    include: {
      client: { select: { id: true, clientCode: true, name: true, phone: true } },
      items: true,
      createdBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const filtered = search
    ? quotations.filter(
        (q) =>
          q.quoteNumber.toLowerCase().includes(search) ||
          q.prospectName.toLowerCase().includes(search) ||
          q.title.toLowerCase().includes(search)
      )
    : quotations;

  const totalValue = quotations.reduce((s, q) => s + q.totalAmount, 0);
  const wonCount = quotations.filter((q) => ["ACCEPTED", "CONVERTED"].includes(q.status)).length;
  const wonValue = quotations
    .filter((q) => ["ACCEPTED", "CONVERTED"].includes(q.status))
    .reduce((s, q) => s + q.totalAmount, 0);

  return apiJson({
    quotations: filtered,
    summary: {
      totalCount: quotations.length,
      totalValue: Math.round(totalValue),
      wonCount,
      wonValue: Math.round(wonValue),
      conversionRate: quotations.length > 0 ? Math.round((wonCount / quotations.length) * 100) : 0,
    },
    canManage: perms["quotations.manage"],
  });
}

const createSchema = z.object({
  clientId: z.string().optional().nullable(),
  prospectName: z.string().trim().min(2, "Enter client or prospect name.").max(140),
  prospectPhone: z.string().trim().max(30).optional().nullable(),
  prospectEmail: z.string().trim().email().optional().or(z.literal("")).nullable(),
  prospectLocation: z.string().trim().max(120).optional().nullable(),
  title: z.string().trim().min(2, "Enter quotation title.").max(200),
  issueDate: z.string().refine(isValidDateKey, "Invalid issue date."),
  validUntil: z.string().refine(isValidDateKey, "Invalid validity date."),
  discount: z.number().nonnegative().default(0),
  gstRate: z.number().min(0).max(28).default(0),
  status: z.enum(["DRAFT", "SENT"]).default("DRAFT"),
  scopeNotes: z.string().trim().max(1200).optional().nullable(),
  termsAndConditions: z.string().trim().max(2000).optional().nullable(),
  items: z
    .array(
      z.object({
        serviceName: z.string().trim().min(2).max(160),
        deliverables: z.string().trim().max(600).optional().default(""),
        quantity: z.number().positive(),
        unitPrice: z.number().nonnegative(),
      })
    )
    .min(1, "Add at least one service line item."),
});

export async function POST(req: Request) {
  const auth = await requirePermission("quotations.manage");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid quotation payload.", 400);

    const d = parsed.data;
    const count = await prisma.quotation.count();
    let seq = count + 1;
    let quoteNumber = `IDM/QTN/2026-27/${String(seq).padStart(3, "0")}`;
    while (await prisma.quotation.findUnique({ where: { quoteNumber } })) {
      seq += 1;
      quoteNumber = `IDM/QTN/2026-27/${String(seq).padStart(3, "0")}`;
    }

    const items = d.items.map((it) => ({
      serviceName: it.serviceName,
      deliverables: it.deliverables || null,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      amount: Math.round(it.quantity * it.unitPrice * 100) / 100,
    }));
    const subtotal = items.reduce((s, it) => s + it.amount, 0);
    const taxable = Math.max(0, subtotal - d.discount);
    const gstAmount = Math.round(taxable * (d.gstRate / 100));
    const totalAmount = Math.round(taxable + gstAmount);

    const quotation = await prisma.quotation.create({
      data: {
        quoteNumber,
        clientId: d.clientId || null,
        prospectName: d.prospectName,
        prospectPhone: d.prospectPhone || null,
        prospectEmail: d.prospectEmail || null,
        prospectLocation: d.prospectLocation || null,
        title: d.title,
        issueDate: d.issueDate,
        validUntil: d.validUntil,
        subtotal,
        discount: d.discount,
        gstRate: d.gstRate,
        gstAmount,
        totalAmount,
        status: d.status,
        scopeNotes: d.scopeNotes || null,
        termsAndConditions: d.termsAndConditions || null,
        createdById: auth.user.id,
        items: { create: items },
      },
      include: { items: true, client: true },
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "QUOTATION_CREATED",
      entityType: "QUOTATION",
      entityId: quotation.id,
      details: { quoteNumber, prospectName: d.prospectName, totalAmount },
      ipAddress: getClientIp(req),
    });

    return apiJson({ quotation }, 201);
  } catch (err) {
    console.error("[Quotation POST Error]:", err);
    return apiError("Failed to create quotation.", 500);
  }
}
