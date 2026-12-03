"use client";
// A table row that opens a page when clicked anywhere on it. The link inside stays the keyboard and screen-reader path.
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

export function RowLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <tr className={className} onClick={(e) => {
      if ((e.target as HTMLElement).closest("a,button,input,form")) return;
      if (e.metaKey || e.ctrlKey) window.open(href, "_blank"); else router.push(href);
    }}>{children}</tr>
  );
}
