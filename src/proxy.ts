import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "idm_session";
const JWT_ISSUER = "idm-smart-tech-erp";
const JWT_AUDIENCE = "idm-erp-portal";
const DEV_FALLBACK_SECRET = "idm-smart-tech-dev-only-key-replace-in-prod-2026";

function getEdgeSecret(): string | null {
  const raw = process.env.JWT_SECRET?.trim();
  if (raw && raw.length >= 32) return raw;
  if (raw && raw.length > 0) return raw.padEnd(32, "#");
  if (process.env.NODE_ENV === "production") return null;
  return DEV_FALLBACK_SECRET;
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  let base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) base64 += "=";
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

interface EdgePayload {
  id: string;
  role: string;
  exp?: number;
  iss?: string;
  aud?: string;
}

async function verifyJwtEdge(token: string): Promise<EdgePayload | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, signatureB64] = parts;

    const header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(headerB64)));
    if (header.alg !== "HS256") return null;

    const secret = getEdgeSecret();
    if (!secret) return null;

    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlToUint8Array(signatureB64) as unknown as BufferSource,
      enc.encode(`${headerB64}.${payloadB64}`) as unknown as BufferSource
    );
    if (!isValid) return null;

    const payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(payloadB64))) as EdgePayload;
    if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) return null;
    if (payload.iss !== JWT_ISSUER) return null;
    if (payload.aud !== JWT_AUDIENCE) return null;
    return payload;
  } catch {
    return null;
  }
}

function applySecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate");
  res.headers.set("Pragma", "no-cache");
  res.headers.set("Expires", "0");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), browsing-topics=()");
  res.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  res.headers.set("X-XSS-Protection", "0");
  if (process.env.NODE_ENV === "production") {
    res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  return res;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname === "/api/health") {
    return applySecurityHeaders(NextResponse.next());
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifyJwtEdge(token) : null;
  const role = session?.role?.toUpperCase();

  if (pathname === "/") {
    return applySecurityHeaders(
      NextResponse.redirect(new URL(session ? "/dashboard" : "/login", req.url))
    );
  }

  if (pathname === "/login") {
    if (session) {
      return applySecurityHeaders(NextResponse.redirect(new URL("/dashboard", req.url)));
    }
    return applySecurityHeaders(NextResponse.next());
  }

  if (pathname.startsWith("/dashboard")) {
    if (!session || !role) {
      const loginUrl = new URL("/login", req.url);
      loginUrl.searchParams.set("redirect", pathname);
      const res = NextResponse.redirect(loginUrl);
      res.cookies.delete(SESSION_COOKIE_NAME);
      return applySecurityHeaders(res);
    }

    // Strict Admin Console guard at edge (DB-level permission guard also enforced in APIs)
    if (pathname.startsWith("/dashboard/admin") && role !== "ADMIN") {
      return applySecurityHeaders(NextResponse.redirect(new URL("/dashboard", req.url)));
    }

    // Strict Salaries & Payroll guard — ONLY Founders & Admin
    if (pathname.startsWith("/dashboard/salaries") && role !== "ADMIN" && role !== "FOUNDER") {
      return applySecurityHeaders(NextResponse.redirect(new URL("/dashboard", req.url)));
    }
  }

  const res = NextResponse.next();
  if (pathname.startsWith("/api") || pathname.startsWith("/dashboard")) {
    applySecurityHeaders(res);
  }
  return res;
}

export default proxy;
export { proxy as middleware };

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
