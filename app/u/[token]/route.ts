// Unsubscribe link from every marketing email (services/campaigns.ts).
// GET shows a one-button page, so link scanners in mail filters that "click"
// every link don't unsubscribe people by accident. POST unsubscribes; it's also
// what Gmail and Yahoo call for one-click unsubscribe (List-Unsubscribe-Post).
import { getConfig } from "@/core/config";
import { db } from "@/core/db";
import { unsubscribe, verifyUnsubscribe } from "@/services/campaigns";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ token: string }> };

const page = (title: string, body: string, status = 200) => new Response(
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f7f7f8;color:#1b1b1f;margin:0;padding:64px 16px;line-height:1.5}main{max-width:480px;margin:0 auto;background:#fff;border:1px solid #e4e4e8;border-radius:10px;padding:28px}h1{font-size:22px;margin:0 0 8px}button{font:inherit;padding:10px 16px;border-radius:6px;border:0;background:#1f6feb;color:#fff;cursor:pointer}p{color:#55555f}</style></head>
<body><main>${body}</main></body></html>`,
  { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } },
);

export async function GET(_req: Request, { params }: Params) {
  const { token } = await params;
  const id = verifyUnsubscribe(token);
  const c = id ? await db.client.findUnique({ where: { id } }) : null;
  if (!c) return page("Link not recognized", `<h1>We couldn't find that link</h1><p>Reply to any of our emails with "unsubscribe" and we'll take you off our list.</p>`, 404);
  if (c.unsubscribedAt) return page("Unsubscribed", `<h1>You're unsubscribed</h1><p>${esc(c.businessName)} won't get any more marketing emails from ${esc(getConfig().agencyName)}.</p>`);
  return page("Unsubscribe", `<h1>Unsubscribe ${esc(c.businessName)}?</h1><p>You won't get any more marketing emails from ${esc(getConfig().agencyName)}.</p><form method="post"><button>Unsubscribe</button></form>`);
}

export async function POST(_req: Request, { params }: Params) {
  const { token } = await params;
  const id = verifyUnsubscribe(token);
  const c = id ? await unsubscribe(db, id) : null;
  if (!c) return page("Link not recognized", `<h1>We couldn't find that link</h1><p>Reply to any of our emails with "unsubscribe" and we'll take you off our list.</p>`, 404);
  return page("Unsubscribed", `<h1>You're unsubscribed</h1><p>${esc(c.businessName)} won't get any more marketing emails from ${esc(getConfig().agencyName)}. Sorry for the bother.</p>`);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
