import { apiError, apiJson, checkRateLimit, getClientIp, getPermissionsForRole, requireAuth, verifyCronSecret } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { runWhatsAppAutomationCycle } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

async function handleRun(req: Request) {
  const rl = checkRateLimit(`cron-wa:${getClientIp(req)}`, 10, 5 * 60 * 1000);
  if (!rl.allowed) {
    return apiError(`Too many automation requests. Try again in ${rl.retryAfterSec}s.`, 429);
  }

  let actorId: string | null = null;
  let actorName = "CRON_SCHEDULER";
  let actorRole = "SYSTEM";

  if (!verifyCronSecret(req)) {
    const auth = await requireAuth();
    if (auth.errorResponse) return apiError("Unauthorized: Invalid cron secret or session.", 401);
    const perms = await getPermissionsForRole(auth.user.role);
    if (!perms["whatsapp.automations"]) {
      return apiError("Forbidden: Missing whatsapp.automations permission.", 403);
    }
    actorId = auth.user.id;
    actorName = auth.user.name;
    actorRole = auth.user.role;
  }

  try {
    const summary = await runWhatsAppAutomationCycle(actorId);
    await logAudit({
      actorId,
      actorName,
      actorRole,
      action: "WHATSAPP_AUTOMATION_RUN",
      entityType: "WHATSAPP",
      details: {
        dispatched: summary.dispatched,
        skipped: summary.skipped,
        overdueUpdated: summary.overdueUpdated,
      },
      ipAddress: getClientIp(req),
    });
    return apiJson({ success: true, ...summary });
  } catch (err) {
    console.error("[Cron WhatsApp Error]:", err);
    return apiError("Automation cycle failed.", 500);
  }
}

export async function GET(req: Request) {
  return handleRun(req);
}

export async function POST(req: Request) {
  return handleRun(req);
}
