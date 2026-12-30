import { prisma } from "@/lib/prisma";
import { apiJson, requirePermission } from "@/lib/auth-guard";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requirePermission("whatsapp.view");
  if (auth.errorResponse) return auth.errorResponse;

  const url = new URL(req.url);
  const status = url.searchParams.get("status");

  const logs = await prisma.whatsAppLog.findMany({
    where: status && status !== "ALL" ? { status } : undefined,
    include: {
      client: { select: { name: true, clientCode: true } },
      invoice: { select: { invoiceNumber: true } },
      rule: { select: { name: true } },
      sentBy: { select: { name: true } },
    },
    orderBy: { sentAt: "desc" },
    take: 100,
  });

  return apiJson({ logs });
}
