import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const isWindows = process.platform === "win32";

function runLocalBin(binName, args, extraEnv = {}) {
  const ext = isWindows ? ".cmd" : "";
  const binPath = path.join(rootDir, "node_modules", ".bin", `${binName}${ext}`);
  if (!fs.existsSync(binPath)) {
    console.warn(`[IDM Build] Binary not found: ${binPath}`);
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

function sanitizeUrl(raw) {
  if (!raw) return "";
  let url = raw.trim().replace(/^(DATABASE_URL|DIRECT_URL)\s*=\s*/i, "").replace(/^["'`]|["'`]$/g, "").trim();
  if (url.startsWith("ostgresql://") || url.startsWith("ostgres://")) {
    url = `p${url}`;
  }
  return url;
}

async function syncAndSeedPostgresIfConfigured() {
  const dbUrl = sanitizeUrl(process.env.DIRECT_URL || process.env.DATABASE_URL || "");
  if (!/^postgres(ql)?:\/\//i.test(dbUrl)) {
    console.log("[IDM Build] No PostgreSQL DATABASE_URL detected — skipping automatic schema sync & seed.");
    return;
  }

  if (process.env.AUTO_DB_SYNC !== "false") {
    console.log("[IDM Build] PostgreSQL DATABASE_URL detected — syncing Prisma schema...");
    const synced = runLocalBin("prisma", ["db", "push", "--skip-generate"], { DATABASE_URL: dbUrl });
    if (!synced) {
      const msg = "[IDM Build] Warning: prisma db push failed (database may be unreachable during build).";
      if (process.env.STRICT_DB_SYNC === "true") {
        console.error(msg);
        process.exit(1);
      }
      console.warn(msg);
      return;
    }
  }

  if (process.env.AUTO_SEED_ON_EMPTY !== "false") {
    try {
      const { PrismaClient } = await import("@prisma/client");
      const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
      const userCount = await prisma.user.count();
      await prisma.$disconnect();

      if (userCount === 0) {
        console.log("[IDM Build] Empty PostgreSQL database detected — running initial real-data seed...");
        const seeded = runLocalBin("tsx", ["prisma/seed.ts"], { DATABASE_URL: dbUrl });
        if (!seeded) {
          console.warn("[IDM Build] Warning: prisma/seed.ts returned non-zero status.");
        }
      } else {
        console.log(`[IDM Build] PostgreSQL database already initialized (${userCount} user accounts found) — skipping seed.`);
      }
    } catch (err) {
      console.warn("[IDM Build] Warning: automatic empty-DB seed check skipped:", err?.message || err);
    }
  }
}

async function main() {
  console.log("[IDM Build] Generating Prisma Client...");
  if (!runLocalBin("prisma", ["generate"])) {
    process.exit(1);
  }

  await syncAndSeedPostgresIfConfigured();

  console.log("[IDM Build] Running Next.js production build...");
  const nextBin = path.join(rootDir, "node_modules", "next", "dist", "bin", "next");
  const buildRes = spawnSync(process.execPath, [nextBin, "build"], {
    cwd: rootDir,
    env: process.env,
    stdio: "inherit",
  });
  process.exit(buildRes.status ?? 1);
}

main().catch((err) => {
  console.error("[IDM Build] Fatal build error:", err);
  process.exit(1);
});
