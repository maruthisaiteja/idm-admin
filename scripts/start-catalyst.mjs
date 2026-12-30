import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const port = String(process.env.X_ZOHO_CATALYST_LISTEN_PORT || process.env.PORT || "9000");
const host = process.env.HOST || "0.0.0.0";
const isWindows = process.platform === "win32";

function sanitizeUrl(raw) {
  if (!raw) return "";
  let url = raw.trim().replace(/^(DATABASE_URL|DIRECT_URL)\s*=\s*/i, "").replace(/^["'`]|["'`]$/g, "").trim();
  if (url.startsWith("ostgresql://") || url.startsWith("ostgres://")) {
    url = `p${url}`;
  }
  return url;
}

function runLocalBin(binName, args, extraEnv = {}) {
  const ext = isWindows ? ".cmd" : "";
  const binPath = path.join(rootDir, "node_modules", ".bin", `${binName}${ext}`);
  if (!fs.existsSync(binPath)) {
    console.warn(`[IDM Boot] Binary not found: ${binPath}`);
    return false;
  }
  const res = spawnSync(binPath, args, {
    cwd: rootDir,
    env: { ...process.env, ...extraEnv },
    stdio: "inherit",
    shell: isWindows,
  });
  return res.status === 0;
}

async function bootstrapDatabase() {
  const dbUrl = sanitizeUrl(process.env.DIRECT_URL || process.env.DATABASE_URL || "");
  if (!/^postgres(ql)?:\/\//i.test(dbUrl)) {
    console.warn(
      "[IDM Boot] DATABASE_URL is not configured with a PostgreSQL connection string (postgresql://...). Database-backed routes require PostgreSQL."
    );
    return;
  }

  if (process.env.AUTO_DB_SYNC !== "false") {
    console.log("[IDM Boot] Syncing Prisma PostgreSQL schema...");
    const ok = runLocalBin("prisma", ["db", "push", "--skip-generate"], { DATABASE_URL: dbUrl });
    if (!ok) {
      console.error("[IDM Boot] Warning: prisma db push returned non-zero status.");
    }
  }

  if (process.env.AUTO_SEED_ON_EMPTY !== "false") {
    try {
      const { PrismaClient } = await import("@prisma/client");
      const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
      const userCount = await prisma.user.count();
      await prisma.$disconnect();

      if (userCount === 0) {
        console.log("[IDM Boot] Empty PostgreSQL database detected — running initial real-data seed...");
        const seeded = runLocalBin("tsx", ["prisma/seed.ts"], { DATABASE_URL: dbUrl });
        if (!seeded) {
          console.error("[IDM Boot] Warning: prisma/seed.ts returned non-zero status.");
        }
      } else {
        console.log(`[IDM Boot] Database ready (${userCount} user accounts found).`);
      }
    } catch (err) {
      console.error("[IDM Boot] Database readiness check skipped:", err?.message || err);
    }
  }
}

async function startServer() {
  await bootstrapDatabase();

  const nextBin = path.join(rootDir, "node_modules", "next", "dist", "bin", "next");
  console.log(`[IDM Boot] Starting Next.js production server on http://${host}:${port}`);

  const child = spawn(process.execPath, [nextBin, "start", "-H", host, "-p", port], {
    cwd: rootDir,
    env: {
      ...process.env,
      PORT: port,
    },
    stdio: "inherit",
  });

  const shutdown = (signal) => {
    console.log(`[IDM Boot] Received ${signal}, shutting down cleanly...`);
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
  console.error("[IDM Boot] Fatal startup error:", err);
  process.exit(1);
});
