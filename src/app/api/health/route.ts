import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { NO_CACHE_HEADERS } from "@/lib/auth-guard";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json(
      {
        status: "ok",
        service: "idm-smart-tech-erp",
        database: "connected",
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  } catch (err) {
    console.error("[Health Check Error]:", err);
    return NextResponse.json(
      {
        status: "degraded",
        service: "idm-smart-tech-erp",
        database: "disconnected",
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: NO_CACHE_HEADERS }
    );
  }
}
