"use client";
// The portal page's share of the preview protection (services/protect.ts):
// copy/save/print shortcuts off. No watermark.
import { useEffect } from "react";

export function PreviewGuard({ script }: { script: string }) {
  useEffect(() => {
    // The same guard the site previews get, installed once.
    if ((window as any).__previewGuard) return;
    (window as any).__previewGuard = true;
    new Function(script)();
  }, [script]);
  return (
    <style>{`html,body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}input,textarea,select{-webkit-user-select:text;user-select:text}img{-webkit-user-drag:none}@media print{body>*{display:none!important}body::after{content:"This design preview can't be printed.";display:block;padding:40px}}`}</style>
  );
}
