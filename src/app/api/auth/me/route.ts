import { prisma } from "@/lib/prisma";
import { apiJson, getPermissionsForRole, requireAuth } from "@/lib/auth-guard";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const [permissions, settings, unreadNotifications, fullUser] = await Promise.all([
    getPermissionsForRole(auth.user.role),
    prisma.companySettings.findUnique({
      where: { id: "default" },
      select: {
        companyName: true,
        tagline: true,
        email: true,
        phone: true,
        officeStartTime: true,
        officeEndTime: true,
        gracePeriodMins: true,
        whatsappProvider: true,
      },
    }),
    prisma.notification.count({
      where: { userId: auth.user.id, isRead: false },
    }),
    prisma.user.findUnique({
      where: { id: auth.user.id },
      select: {
        id: true,
        empCode: true,
        name: true,
        email: true,
        phone: true,
        whatsappPhone: true,
        role: true,
        designation: true,
        department: true,
        bio: true,
        avatarUrl: true,
        joiningDate: true,
        employmentType: true,
        workLocation: true,
        emergencyContact: true,
        skillsJson: true,
      },
    }),
  ]);

  return apiJson({
    user: fullUser,
    permissions,
    company: settings,
    unreadNotifications,
  });
}
