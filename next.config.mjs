/** @type {import('next').NextConfig} */
// Security headers on every response. The portal adds its own stricter ones in middleware.ts.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

export default {
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // Saved web pages uploaded for sites that block automated reading (Vercel caps a request at 4.5 MB).
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  serverExternalPackages: ["@prisma/client", "exceljs"],
  // Files read at runtime with fs: bundled case studies and committed theme screenshots.
  outputFileTracingIncludes: {
    "/admin/**": ["./case-studies/*/client.json", "./case-studies/*/profile.json", "./case-studies/*/snapshot/**"],
    "/p/**": ["./previews/**", "./engine-assets/**"],
    "/admin/site/**": ["./previews/**", "./engine-assets/**"],
  },
};
