import { PrismaClient } from "@prisma/client";

function sanitizeDatabaseUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  let url = raw.trim();
  url = url.replace(/^(DATABASE_URL|DIRECT_URL)\s*=\s*/i, "");
  url = url.replace(/^["'`]|["'`]$/g, "").trim();
  if (url.startsWith("ostgresql://") || url.startsWith("ostgres://")) {
    url = `p${url}`;
  }
  return url;
}

function getOptimizedDatabaseUrl(): string | undefined {
  const sanitized = sanitizeDatabaseUrl(process.env.DATABASE_URL);
  if (!sanitized) return undefined;
  process.env.DATABASE_URL = sanitized;

  // Apply PostgreSQL/Supabase transaction pooler defaults only for Postgres URLs
  if (/^postgres(ql)?:\/\//i.test(sanitized)) {
    let url = sanitized;
    if (url.includes("pooler.supabase.com:5432") || url.includes(".supabase.co:5432")) {
      url = url.replace(":5432", ":6543");
    }
    if (url.includes("pooler.supabase.com") && !url.includes("pgbouncer=true")) {
      url += (url.includes("?") ? "&" : "?") + "pgbouncer=true";
    }
    if (!url.includes("connection_limit")) {
      url += (url.includes("?") ? "&" : "?") + "connection_limit=10&pool_timeout=20";
    }
    return url;
  }

  // SQLite or other connectors pass through untouched
  return sanitized;
}

if (process.env.DIRECT_URL) {
  const cleanDirect = sanitizeDatabaseUrl(process.env.DIRECT_URL);
  if (cleanDirect) process.env.DIRECT_URL = cleanDirect;
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const optimizedUrl = getOptimizedDatabaseUrl();

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: optimizedUrl ? { db: { url: optimizedUrl } } : undefined,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

// Retain singleton across warm serverless/container executions in all environments
globalForPrisma.prisma = prisma;
