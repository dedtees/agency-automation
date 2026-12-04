"use client";
// Friendly error page instead of the framework default. The details go to the server logs.
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main style={{ maxWidth: 560, margin: "15vh auto", padding: "0 20px", textAlign: "center" }}>
      <h1 style={{ fontFamily: "Georgia, serif", fontWeight: 500, color: "#1a174a" }}>Something went wrong</h1>
      <p className="muted">Sorry about that. Nothing was charged. Please try again in a minute.</p>
      <button className="btn" onClick={reset}>Try again</button>
    </main>
  );
}
