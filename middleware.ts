// Adds no-store / noindex / no-framing headers to the client portal, and protects /admin with HTTP Basic auth (user "admin", password ADMIN_PASSWORD).
// Placeholder until real login is chosen. With no password set, admin is open
// in development and locked in production.
import { NextResponse, type NextRequest } from "next/server";

// Wrong-password lockout: 10 failures from one address in 15 minutes locks that
// address out for 15 minutes. Kept in memory, so it is per server instance; a
// Vercel Firewall rate-limit rule on /admin backs it up across instances.
const FAILS = new Map<string, { n: number; first: number }>();
const MAX_FAILS = 10, WINDOW_MS = 15 * 60_000;

/** Exported for tests. */
export function tooManyFailures(ip: string, now = Date.now()) {
  const f = FAILS.get(ip);
  if (!f) return false;
  if (now - f.first > WINDOW_MS) { FAILS.delete(ip); return false; }
  return f.n >= MAX_FAILS;
}
export function recordFailure(ip: string, now = Date.now()) {
  const f = FAILS.get(ip);
  if (!f || now - f.first > WINDOW_MS) FAILS.set(ip, { n: 1, first: now });
  else f.n++;
  if (FAILS.size > 10_000) FAILS.clear(); // never let it grow without bound
}

/** Compares in constant time, so the password can't be guessed a character at a time. */
function sameText(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

const adminHeaders = (res: NextResponse) => {
  res.headers.set("cache-control", "private, no-store, max-age=0");
  res.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
  return res;
};

export function middleware(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/p/")) {
    // Client portal pages: never cached, indexed or framed by another site (see services/protect.ts; kept inline for the edge runtime).
    const res = NextResponse.next();
    res.headers.set("cache-control", "private, no-store, max-age=0");
    res.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
    res.headers.set("x-frame-options", "SAMEORIGIN");
    res.headers.set("content-security-policy", "frame-ancestors 'self'");
    res.headers.set("referrer-policy", "no-referrer");
    return res;
  }
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) {
    return process.env.NODE_ENV === "production" ? new NextResponse("Admin disabled: set ADMIN_PASSWORD", { status: 503 }) : NextResponse.next();
  }
  // Vercel sets x-real-ip to the visitor's address (and overwrites any sent by the visitor).
  const ip = req.headers.get("x-real-ip") || (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (tooManyFailures(ip)) return new NextResponse("Too many wrong passwords. Try again in 15 minutes.", { status: 429, headers: { "retry-after": "900" } });
  const h = req.headers.get("authorization") ?? "";
  const [scheme, enc] = h.split(" ");
  if (scheme === "Basic" && enc) {
    let user = "", pass = "";
    try { const raw = atob(enc); const i = raw.indexOf(":"); user = raw.slice(0, i); pass = raw.slice(i + 1); } catch { /* malformed */ }
    if (sameText(user, "admin") && sameText(pass, pw)) return adminHeaders(NextResponse.next());
    recordFailure(ip);
  }
  return new NextResponse("Authentication required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="admin"' } });
}

export const config = { matcher: ["/admin/:path*", "/p/:path*"] };
