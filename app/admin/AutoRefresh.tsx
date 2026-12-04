"use client";
// Re-reads the dashboard every minute while the tab is visible, so the activity feed stays current.
// It skips a refresh while you're typing in a form, so nothing you've entered is disturbed.
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      const el = document.activeElement;
      if (document.visibilityState !== "visible" || (el && el.closest("form"))) return;
      router.refresh();
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
