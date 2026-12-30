import nodeCron from "node-cron";
import { runWhatsAppAutomationCycle } from "./whatsapp";

let started = false;

export function startErpScheduler() {
  if (started) return;
  started = true;

  // Daily at 09:00 AM IST (03:30 UTC): sync overdue invoices and run WhatsApp automation cycle
  nodeCron.schedule("30 3 * * *", async () => {
    try {
      const summary = await runWhatsAppAutomationCycle(null);
      console.log("[IDM Scheduler] Daily automation cycle completed:", summary);
    } catch (err) {
      console.error("[IDM Scheduler] Automation cycle failed:", err);
    }
  });
}
