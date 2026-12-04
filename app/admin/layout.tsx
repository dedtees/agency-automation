import Link from "next/link";
import type { ReactNode } from "react";
import { db } from "@/core/db";
import { getConfig } from "@/core/config";
import { runJobsAction } from "./actions";
import { NavLinks } from "./NavLinks";
import "./admin.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "PAWA · Pinpoint Automated Website Agency" };

const FONTS = "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  if (!process.env.DATABASE_URL) {
    return (
      <main>
        <h1>Almost there</h1>
        <p>The app is deployed but has no database yet. Connect a Postgres database in Vercel (Storage &gt; Neon sets <code>DATABASE_URL</code> for you), then redeploy. Steps are in DEPLOY.md.</p>
      </main>
    );
  }
  const cfg = getConfig();
  const [outbox, leads, jobs] = await Promise.all([
    db.outboundMessage.count({ where: { status: "PENDING_APPROVAL" } }),
    db.lead.count({ where: { status: "NEW" } }),
    db.job.count({ where: { status: "QUEUED", runAt: { lte: new Date() } } }),
  ]);
  const badge = (n: number) => (n ? <span className="badge">{n}</span> : null);
  return (
    <div className="ad">
      <link rel="stylesheet" href={FONTS} />
      <header className="ad-bar"><div className="ad-wrap">
        <Link href="/admin" className="ad-brand">
          {cfg.agencyLogo ? <img src={cfg.agencyLogo} alt={cfg.agencyName} /> : <strong>{cfg.agencyName}</strong>}
          <span>PAWA</span>
        </Link>
        <NavLinks items={[
          { href: "/admin", label: "Clients" },
          { href: "/admin/leads", label: "Leads", badge: badge(leads) },
          { href: "/admin/outbox", label: "Outbox", badge: badge(outbox) },
        ]} />
        <form action={runJobsAction} className="ad-jobs">
          <button title="Background work: building designs, follow-ups, deliveries. Click to run what's queued now.">
            <span className={`dot ${jobs ? "busy" : ""}`} aria-hidden />
            {jobs ? `Background jobs · ${jobs} queued` : "Background jobs · all caught up"}
          </button>
        </form>
      </div></header>
      <main className="ad-wrap ad-main">{children}</main>
    </div>
  );
}
