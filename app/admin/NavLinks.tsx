"use client";
// Top-bar links, with the current section highlighted.
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NavLinks({ items }: { items: { href: string; label: string; badge?: ReactNode }[] }) {
  const path = usePathname() ?? "";
  const on = (href: string) => (href === "/admin" ? path === "/admin" || path.startsWith("/admin/clients") : path.startsWith(href));
  return (
    <nav>
      {items.map((i) => (
        <Link key={i.href} href={i.href} className={on(i.href) ? "on" : ""} aria-current={on(i.href) ? "page" : undefined}>{i.label} {i.badge}</Link>
      ))}
    </nav>
  );
}
