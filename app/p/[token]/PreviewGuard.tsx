"use client";
// The portal page's share of the preview protection (services/protect.ts):
// the client's watermark over everything, and copy/save/print shortcuts off.
import { useEffect } from "react";

export function PreviewGuard({ background, label, script }: { background: string; label: string; script: string }) {
  useEffect(() => {
    // The same guard the site previews get, installed once.
    if ((window as any).__previewGuard) return;
    (window as any).__previewGuard = true;
    new Function(script)();
  }, [script]);
  return (
    <>
      <div aria-hidden="true" style={{ position: "fixed", inset: 0, zIndex: 2147483646, pointerEvents: "none", backgroundImage: background, backgroundRepeat: "repeat" }} />
      <div aria-hidden="true" style={{ position: "fixed", left: 12, bottom: 12, zIndex: 2147483647, pointerEvents: "none", font: "600 11px/1.2 Arial, sans-serif", letterSpacing: ".04em", color: "#fff", background: "rgba(17,17,17,.78)", padding: "6px 9px", borderRadius: 4 }}>{label}</div>
      <style>{`html,body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}input,textarea,select{-webkit-user-select:text;user-select:text}img{-webkit-user-drag:none}@media print{body>*{display:none!important}body::after{content:"This design preview can't be printed.";display:block;padding:40px}}`}</style>
    </>
  );
}
