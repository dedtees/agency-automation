"use client";
// A live, scaled-down view of a page: renders it at a real device width and
// shrinks it to fit its box, so the laptop and phone mockups show the actual site.
import { useEffect, useRef, useState } from "react";

export function ScaledFrame({ src, width, height, title }: { src: string; width: number; height: number; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / width);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  return (
    <div ref={box} style={{ position: "absolute", inset: 0 }}>
      {scale > 0 && (
        <iframe src={src} title={title} loading="lazy" tabIndex={-1} aria-hidden="true" className="frame"
          style={{ width, height: Math.max(height, (box.current?.clientHeight ?? 0) / scale), transform: `scale(${scale})` }} />
      )}
    </div>
  );
}
