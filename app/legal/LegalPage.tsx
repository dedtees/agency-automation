// Shared look for the privacy policy and terms: plain, readable, on-brand.
import type { ReactNode } from "react";
import { getConfig } from "@/core/config";
import "./legal.css";

export const LEGAL_UPDATED = "December 4, 2026";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  const cfg = getConfig();
  return (
    <div className="legal">
      <header><div className="wrap">
        {cfg.agencyLogo ? <img src={cfg.agencyLogo} alt={cfg.agencyName} /> : <strong>{cfg.agencyName}</strong>}
        <nav><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav>
      </div></header>
      <article className="wrap">
        <h1>{title}</h1>
        <p className="updated">Last updated {LEGAL_UPDATED}</p>
        {children}
        <h2>Contact us</h2>
        <p>{cfg.agencyName}{cfg.agencyPostalAddress ? <><br />{cfg.agencyPostalAddress}</> : null}<br /><a href={`mailto:${cfg.agencyFromEmail}`}>{cfg.agencyFromEmail}</a></p>
      </article>
    </div>
  );
}
