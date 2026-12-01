// Adds no-store / noindex / no-framing headers to the client portal, and protects /admin with HTTP Basic auth (user "admin", password ADMIN_PASSWORD).
// Placeholder until real login is chosen. With no password set, admin is open
// in development and locked in production.
import { NextResponse, type NextRequest } from "next/server";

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
  const h = req.headers.get("authorization") ?? "";
  const [scheme, enc] = h.split(" ");
  if (scheme === "Basic" && enc) {
    const [user, pass] = atob(enc).split(":");
    if (user === "admin" && pass === pw) return NextResponse.next();
  }
  return new NextResponse("Authentication required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="admin"' } });
}

export const config = { matcher: ["/admin/:path*", "/p/:path*"] };
