import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth";
import { NO_CACHE_HEADERS } from "@/lib/auth-guard";

export const dynamic = "force-dynamic";

export async function POST() {
  const response = NextResponse.json({ success: true }, { headers: NO_CACHE_HEADERS });
  clearSessionCookie(response);
  return response;
}
