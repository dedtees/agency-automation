/** @type {import('next').NextConfig} */
export default {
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
