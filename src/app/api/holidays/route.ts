import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, requireAuth, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { isValidDateKey } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const url = new URL(req.url);
  const year = url.searchParams.get("year");

  const holidays = await prisma.holiday.findMany({
    where: year ? { dateKey: { startsWith: `${year}-` } } : undefined,
    orderBy: { dateKey: "asc" },
  });
  return apiJson({ holidays });
}

const createSchema = z.object({
  dateKey: z.string().refine(isValidDateKey, "Invalid date."),
  name: z.string().trim().min(2, "Enter a holiday name.").max(120),
  type: z.enum(["NATIONAL", "REGIONAL", "COMPANY", "CUSTOM", "OPTIONAL"]).default("CUSTOM"),
  description: z.string().trim().max(300).optional(),
});

export async function POST(req: Request) {
  const auth = await requirePermission("holidays.manage");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) return apiError(parsed.error.issues[0]?.message || "Invalid holiday.", 400);

    const existing = await prisma.holiday.findUnique({ where: { dateKey: parsed.data.dateKey } });
    if (existing) return apiError("A holiday already exists on this date.", 409);

    const holiday = await prisma.holiday.create({
      data: {
        ...parsed.data,
        isActive: true,
        createdById: auth.user.id,
        createdByName: auth.user.name,
      },
    });

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "HOLIDAY_CREATED",
      entityType: "HOLIDAY",
      entityId: holiday.id,
      details: parsed.data,
      ipAddress: getClientIp(req),
    });

    return apiJson({ holiday }, 201);
  } catch (err) {
    console.error("[Holiday POST Error]:", err);
    return apiError("Failed to create holiday.", 500);
  }
}
