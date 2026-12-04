// Friendly 404, also shown for expired or mistyped private preview links.
export default function NotFound() {
  return (
    <main style={{ maxWidth: 560, margin: "15vh auto", padding: "0 20px", textAlign: "center" }}>
      <h1 style={{ fontFamily: "Georgia, serif", fontWeight: 500, color: "#1a174a" }}>This page isn&apos;t here</h1>
      <p className="muted">If you followed a private preview link, it may have expired. Reply to the email we sent you and we&apos;ll send a fresh one.</p>
    </main>
  );
}
