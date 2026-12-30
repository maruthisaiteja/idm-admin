import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { Role } from "./types";

export const SESSION_COOKIE_NAME = "idm_session";
export const JWT_ISSUER = "idm-smart-tech-erp";
export const JWT_AUDIENCE = "idm-erp-portal";
const DEV_FALLBACK_SECRET = "idm-smart-tech-dev-only-key-replace-in-prod-2026";

export function getJwtSecret(): string {
  const raw = process.env.JWT_SECRET?.trim();
  if (raw && raw.length >= 32) return raw;
  if (raw && raw.length > 0) return raw.padEnd(32, "#");
  if (process.env.NODE_ENV === "production") {
    throw new Error("CRITICAL: JWT_SECRET environment variable must be configured with at least 32 characters.");
  }
  return DEV_FALLBACK_SECRET;
}

export interface SessionPayload {
  id: string;
  empCode: string;
  email: string;
  name: string;
  role: Role;
  designation: string;
  department: string;
  tokenVersion: number;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(password, salt);
}

/**
 * Strict bcrypt-only password verification (zero plaintext or hardcoded fallbacks).
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!password || !hash) return false;
  if (!hash.startsWith("$2a$") && !hash.startsWith("$2b$") && !hash.startsWith("$2y$")) {
    return false;
  }
  return bcrypt.compare(password, hash);
}

export function createSessionToken(payload: SessionPayload): string {
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: "HS256",
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    expiresIn: "24h",
  });
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    return jwt.verify(token, getJwtSecret(), {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }) as SessionPayload;
  } catch {
    return null;
  }
}

export async function getSessionFromCookies(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

const isSecureCookie =
  process.env.NODE_ENV === "production" && process.env.ALLOW_INSECURE_HTTP_COOKIE !== "true";

export function attachSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isSecureCookie,
    sameSite: "lax",
    maxAge: 60 * 60 * 24, // 24 hours
    path: "/",
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: isSecureCookie,
    sameSite: "lax",
    maxAge: 0,
    expires: new Date(0),
    path: "/",
  });
}
