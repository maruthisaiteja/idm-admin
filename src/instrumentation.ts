export async function register() {
  const isServerless = Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.ZC_ENV ||
      process.env.X_ZOHO_CATALYST_IS_LOCAL === "false"
  );
  const shouldBoot = process.env.ENABLE_INTERNAL_CRON === "true" && !isServerless;

  if (process.env.NEXT_RUNTIME === "nodejs" && shouldBoot) {
    const { startErpScheduler } = await import("./lib/scheduler");
    startErpScheduler();
    console.log("[IDM Smart Tech ERP] Internal reminder scheduler started.");
  }
}
