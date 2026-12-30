import { prisma } from "@/lib/prisma";
import { apiJson, requirePermission } from "@/lib/auth-guard";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requirePermission("admin.audit_logs");
  if (auth.errorResponse) return auth.errorResponse;

  const url = new URL(req.url);
  const entityType = url.searchParams.get("entityType");
  const search = url.searchParams.get("search")?.trim().toLowerCase();

  const logs = await prisma.auditLog.findMany({
    where: entityType && entityType !== "ALL" ? { entityType } : undefined,
    orderBy: { createdAt: "desc" },
    take: 150,
  });

  const filtered = search
    ? logs.filter(
        (l) =>
          l.actorName.toLowerCase().includes(search) ||
          l.action.toLowerCase().includes(search) ||
          l.entityType.toLowerCase().includes(search)
      )
    : logs;

  return apiJson({ logs: filtered });
}
