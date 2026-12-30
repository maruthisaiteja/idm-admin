import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const port = String(process.env.X_ZOHO_CATALYST_LISTEN_PORT || process.env.PORT || "9000");
const host = process.env.HOST || "0.0.0.0";
const isWindows = process.platform === "win32";

// Ensure a default SQLite URL if DATABASE_URL is not configured yet
// Note: Prisma resolves relative SQLite paths relative to prisma/schema.prisma -> prisma/dev.db
if (!process.env.DATABASE_URL?.trim()) {
  process.env.DATABASE_URL = "file:./dev.db";
  console.log("[IDM Catalyst Boot] DATABASE_URL not set — defaulting to file:./dev.db (prisma/dev.db)");
}

function runLocalBin(binName, args) {
  const ext = isWindows ? ".cmd" : "";
  const binPath = path.join(rootDir, "node_modules", ".bin", `${binName}${ext}`);
  if (!fs.existsSync(binPath)) {
    console.warn(`[IDM Catalyst Boot] Binary not found: ${binPath}`);
    return false;
  }
  const res = spawnSync(binPath, args, {
    cwd: rootDir,
    env: process.env,
    stdio: "inherit",
    shell: isWindows,
  });
  return res.status === 0;
}

async function bootstrapDatabase() {
  if (process.env.AUTO_DB_SYNC !== "false") {
    console.log("[IDM Catalyst Boot] Syncing Prisma schema...");
    const ok = runLocalBin("prisma", ["db", "push", "--skip-generate"]);
    if (!ok) {
      console.error("[IDM Catalyst Boot] Warning: prisma db push returned non-zero status.");
    }
  }

  if (process.env.AUTO_SEED_ON_EMPTY !== "false") {
    try {
      const { PrismaClient } = await import("@prisma/client");
      const prisma = new PrismaClient();
      const userCount = await prisma.user.count();
      await prisma.$disconnect();

      if (userCount === 0) {
        console.log("[IDM Catalyst Boot] Empty database detected — running initial real-data seed...");
        const seeded = runLocalBin("tsx", ["prisma/seed.ts"]);
        if (!seeded) {
          console.error("[IDM Catalyst Boot] Warning: prisma/seed.ts returned non-zero status.");
        }
      } else {
        console.log(`[IDM Catalyst Boot] Database ready (${userCount} user accounts found).`);
      }
    } catch (err) {
      console.error("[IDM Catalyst Boot] Database readiness check skipped:", err?.message || err);
    }
  }
}

async function startServer() {
  await bootstrapDatabase();

  const nextBin = path.join(rootDir, "node_modules", "next", "dist", "bin", "next");
  console.log(`[IDM Catalyst Boot] Starting Next.js production server on http://${host}:${port}`);

  const child = spawn(process.execPath, [nextBin, "start", "-H", host, "-p", port], {
    cwd: rootDir,
    env: {
      ...process.env,
      PORT: port,
    },
    stdio: "inherit",
  });

  const shutdown = (signal) => {
    console.log(`[IDM Catalyst Boot] Received ${signal}, shutting down cleanly...`);
    if (!child.killed) {
      child.kill(signal);
    }
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exit(code ?? 0);
    }
  });
}

startServer().catch((err) => {
  console.error("[IDM Catalyst Boot] Fatal startup error:", err);
  process.exit(1);
});
