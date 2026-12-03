"use client";
// A gently bouncing "scroll" arrow on the right edge of the portal, so clients
// know there's more below the first screen. It fades out once they scroll,
// comes back if they return to the top, and hides near the bottom of the page.
// Clicking it scrolls down one screen. No bounce for people who prefer reduced motion.
import { useEffect, useState } from "react";

export function ScrollCue() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const update = () => {
      const nearBottom = window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 200;
      setShow(window.scrollY < 120 && !nearBottom);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => { window.removeEventListener("scroll", update); window.removeEventListener("resize", update); };
  }, []);
  return (
    <button type="button" className={`scroll-cue${show ? " on" : ""}`} aria-label="Scroll down to see more" tabIndex={show ? 0 : -1}
      onClick={() => window.scrollBy({ top: window.innerHeight * 0.85, behavior: "smooth" })}>
      <span>Scroll</span>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 4v15m0 0-6-6m6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  );
}
