import { prisma } from "./prisma";

interface AuditInput {
  actorId?: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function logAudit(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        actorName: input.actorName,
        actorRole: input.actorRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        detailsJson: input.details ? JSON.stringify(input.details) : null,
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error("[AuditLog Error]:", err);
  }
}

export async function createNotification(params: {
  userId: string;
  title: string;
  message: string;
  type?: "INFO" | "LEAVE" | "ATTENDANCE" | "INVOICE" | "WHATSAPP" | "SYSTEM";
  link?: string;
}): Promise<void> {
  try {
    await prisma.notification.create({
      data: {
        userId: params.userId,
        title: params.title,
        message: params.message,
        type: params.type ?? "INFO",
        link: params.link ?? null,
      },
    });
  } catch (err) {
    console.error("[Notification Error]:", err);
  }
}

export async function notifyApprovers(params: {
  title: string;
  message: string;
  type?: "INFO" | "LEAVE" | "ATTENDANCE" | "INVOICE" | "WHATSAPP" | "SYSTEM";
  link?: string;
  excludeUserId?: string;
}): Promise<void> {
  try {
    const approvers = await prisma.user.findMany({
      where: {
        isActive: true,
        role: { in: ["ADMIN", "FOUNDER", "MANAGER"] },
      },
      select: { id: true },
    });
    const targets = approvers.filter((u) => u.id !== params.excludeUserId);
    if (targets.length === 0) return;
    await prisma.notification.createMany({
      data: targets.map((t) => ({
        userId: t.id,
        title: params.title,
        message: params.message,
        type: params.type ?? "INFO",
        link: params.link ?? null,
      })),
    });
  } catch (err) {
    console.error("[NotifyApprovers Error]:", err);
  }
}
