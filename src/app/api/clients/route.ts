import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, getPermissionsForRole, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { isValidDateKey } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requirePermission("clients.view");
  if (auth.errorResponse) return auth.errorResponse;

  const perms = await getPermissionsForRole(auth.user.role);
  const url = new URL(req.url);
  const search = url.searchParams.get("search")?.trim().toLowerCase();
  const status = url.searchParams.get("status");
  const category = url.searchParams.get("category");

  const clients = await prisma.client.findMany({
    where: {
      ...(status && status !== "ALL" ? { status } : {}),
      ...(category && category !== "ALL" ? { category } : {}),
    },
    include: {
      accountManager: { select: { id: true, name: true, avatarUrl: true } },
      invoices: {
        where: { status: { not: "CANCELLED" } },
        select: { id: true, status: true, totalAmount: true, paidAmount: true, balanceDue: true },
      },
    },
    orderBy: { clientCode: "asc" },
  });

  const enriched = clients.map((c) => {
    const outstanding = c.invoices
      .filter((i) => ["SENT", "PARTIAL", "OVERDUE"].includes(i.status))
      .reduce((s, i) => s + i.balanceDue, 0);
    const overdueCount = c.invoices.filter((i) => i.status === "OVERDUE").length;
    const totalBilled = c.invoices.filter((i) => i.status !== "DRAFT").reduce((s, i) => s + i.totalAmount, 0);
    return {
      ...c,
      outstanding: Math.round(outstanding),
      overdueCount,
      totalBilled: Math.round(totalBilled),
      invoiceCount: c.invoices.length,
      invoices: undefined,
    };
  });

  const filtered = search
    ? enriched.filter(
        (c) =>
          c.name.toLowerCase().includes(search) ||
          c.clientCode.toLowerCase().includes(search) ||
          (c.contactPerson || "").toLowerCase().includes(search) ||
          (c.location || "").toLowerCase().includes(search)
      )
    : enriched;

  return apiJson({
    clients: filtered,
    canManage: perms["clients.manage"],
  });
}

const createSchema = z.object({
  name: z.string().trim().min(2).max(140),
  contactPerson: z.string().trim().max(100).optional(),
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().min(8).max(25),
  whatsappNumber: z.string().trim().max(25).optional(),
  category: z.string().trim().min(2).max(60),
  location: z.string().trim().max(120).optional(),
  gstin: z.string().trim().max(20).optional(),
  services: z.array(z.string()).default([]),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "ONE_TIME"]).default("MONTHLY"),
  monthlyRetainer: z.number().nonnegative().default(0),
  status: z.enum(["ACTIVE", "PAUSED", "CHURNED"]).default("ACTIVE"),
  accountManagerId: z.string().optional().nullable(),
  nextRenewalDate: z.string().refine(isValidDateKey).optional().or(z.literal("")),
  notes: z.string().trim().max(600).optional(),
});

export async function POST(req: Request) {
  const auth = await requirePermission("clients.manage");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid client data.", 400);

    const count = await prisma.client.count();
    const clientCode = `CL-${String(count + 1).padStart(3, "0")}`;
    const d = parsed.data;

    const created = await prisma.client.create({
      data: {
        clientCode,
        name: d.name,
        contactPerson: d.contactPerson || null,
        email: d.email || null,
        phone: d.phone,
        whatsappNumber: d.whatsappNumber || d.phone,
        category: d.category,
        location: d.location || null,
        gstin: d.gstin || null,
        servicesJson: JSON.stringify(d.services),
        billingCycle: d.billingCycle,
        monthlyRetainer: d.monthlyRetainer,
        status: d.status,
        accountManagerId: d.accountManagerId || auth.user.id,
        nextRenewalDate: d.nextRenewalDate || null,
        notes: d.notes || null,
      },
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "CLIENT_CREATED",
      entityType: "CLIENT",
      entityId: created.id,
      details: { clientCode, name: d.name, retainer: d.monthlyRetainer },
      ipAddress: getClientIp(req),
    });

    return apiJson({ client: created }, 201);
  } catch (err) {
    console.error("[Client POST Error]:", err);
    return apiError("Failed to create client.", 500);
  }
}
