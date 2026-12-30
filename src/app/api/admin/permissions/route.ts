import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiJson, getClientIp, getPermissionsForRole, requirePermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { PERMISSION_DEFINITIONS } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePermission("admin.settings");
  if (auth.errorResponse) return auth.errorResponse;

  const [founder, manager, employee] = await Promise.all([
    getPermissionsForRole("FOUNDER"),
    getPermissionsForRole("MANAGER"),
    getPermissionsForRole("EMPLOYEE"),
  ]);

  return apiJson({
    definitions: PERMISSION_DEFINITIONS,
    matrix: {
      FOUNDER: founder,
      MANAGER: manager,
      EMPLOYEE: employee,
    },
  });
}

const patchSchema = z.object({
  updates: z.array(
    z.object({
      role: z.enum(["FOUNDER", "MANAGER", "EMPLOYEE"]),
      permissionKey: z.string(),
      allowed: z.boolean(),
    })
  ),
});

export async function PATCH(req: Request) {
  const auth = await requirePermission("admin.settings");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) return apiError("Invalid permissions payload.", 400);

    const validKeys = new Set(PERMISSION_DEFINITIONS.map((d) => d.key));
    for (const u of parsed.data.updates) {
      if (!validKeys.has(u.permissionKey as never)) continue;
      await prisma.rolePermission.upsert({
        where: { role_permissionKey: { role: u.role, permissionKey: u.permissionKey } },
        update: { allowed: u.allowed },
        create: { role: u.role, permissionKey: u.permissionKey, allowed: u.allowed },
      });
    }

    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRole: auth.user.role,
      action: "RBAC_PERMISSIONS_UPDATED",
      entityType: "ROLE_PERMISSION",
      details: { count: parsed.data.updates.length, updates: parsed.data.updates.slice(0, 10) },
      ipAddress: getClientIp(req),
    });

    return apiJson({ success: true });
  } catch (err) {
    console.error("[Permissions PATCH Error]:", err);
    return apiError("Failed to save permissions.", 500);
  }
}
