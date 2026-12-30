import dns from "dns/promises";
import { URL } from "url";

export function isPrivateIp(ip: string): boolean {
  const ipv4Parts = ip.split(".").map(Number);
  if (ipv4Parts.length === 4 && ipv4Parts.every((p) => !Number.isNaN(p) && p >= 0 && p <= 255)) {
    const [a, b] = ipv4Parts;
    if (a === 127) return true;
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 0) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  const normalized = ip.toLowerCase();
  return (
    normalized === "::1" ||
    normalized === "::" ||
    normalized.startsWith("fe80:") ||
    normalized.startsWith("fc00:") ||
    normalized.startsWith("fd00:")
  );
}

export async function validateExternalUrl(urlString: string): Promise<{ valid: boolean; reason?: string }> {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { valid: false, reason: "Only HTTP and HTTPS protocols are allowed." };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal") ||
      hostname === "metadata.google.internal"
    ) {
      return { valid: false, reason: "Internal or local hostnames are blocked." };
    }
    if (isPrivateIp(hostname)) {
      return { valid: false, reason: "Private or link-local IP addresses are blocked." };
    }
    const records = await dns.lookup(hostname, { all: true });
    for (const record of records) {
      if (isPrivateIp(record.address)) {
        return { valid: false, reason: "Target hostname resolves to a restricted private network." };
      }
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: "Invalid or unresolvable URL." };
  }
}
