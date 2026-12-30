import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requireRole } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireRole(["ADMIN", "FOUNDER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const url = new URL(req.url);
  const month = url.searchParams.get("month");
  const expenses = await prisma.officeExpense.findMany({
    where: month && month !== "ALL" ? { monthKey: month } : undefined,
    orderBy: [{ monthKey: "desc" }, { createdAt: "desc" }],
  });
  return apiJson({ expenses });
}

const createSchema = z.object({
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
  category: z.enum(["RENT", "UTILITY", "SOFTWARE", "MARKETING", "OTHER"]).default("OTHER"),
  title: z.string().trim().min(2).max(140),
  amount: z.number().positive(),
  status: z.enum(["PAID", "DUE"]).default("PAID"),
  notes: z.string().trim().max(400).optional(),
});

export async function POST(req: Request) {
  const auth = await requireRole(["ADMIN", "FOUNDER"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid expense.", 400);

    const expense = await prisma.officeExpense.create({ data: parsed.data });
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "EXPENSE_CREATED",
      entityType: "OFFICE_EXPENSE",
      entityId: expense.id,
      details: parsed.data,
      ipAddress: getClientIp(req),
    });
    return apiJson({ expense }, 201);
  } catch {
    return apiError("Failed to record office expense.", 500);
  }
}
