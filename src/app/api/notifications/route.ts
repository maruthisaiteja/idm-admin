import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, requireAuth } from "@/lib/auth-guard";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: auth.user.id },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    prisma.notification.count({
      where: { userId: auth.user.id, isRead: false },
    }),
  ]);

  return apiJson({ notifications: items, unreadCount });
}

const patchSchema = z.object({
  id: z.string().optional(),
  markAll: z.boolean().optional(),
});

export async function PATCH(req: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return apiError("Invalid notification update.", 400);

    if (parsed.data.markAll) {
      await prisma.notification.updateMany({
        where: { userId: auth.user.id, isRead: false },
        data: { isRead: true },
      });
    } else if (parsed.data.id) {
      await prisma.notification.updateMany({
        where: { id: parsed.data.id, userId: auth.user.id },
        data: { isRead: true },
      });
    }

    return apiJson({ success: true });
  } catch {
    return apiError("Failed to update notifications.", 500);
  }
}
