"use client";
// The client's tick on one section: "Looks good" or "Needs changes", with a
// note on what to change. Saves as soon as they click or leave the note.
import { useState, useTransition } from "react";
import { saveFeedbackAction } from "./actions";

type Verdict = "APPROVED" | "CHANGES" | null;

export function SectionFeedback(props: { token: string; conceptId: string; sectionId: string | null; verdict: Verdict; comment: string | null; label?: string }) {
  const [verdict, setVerdict] = useState<Verdict>(props.verdict);
  const [comment, setComment] = useState(props.comment ?? "");
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const save = (v: Verdict, c = comment) =>
    start(async () => {
      await saveFeedbackAction(props.token, { conceptId: props.conceptId, sectionId: props.sectionId, verdict: v ?? undefined, comment: c || undefined });
      setSaved(true);
    });
  const pick = (v: Verdict) => { const next = verdict === v ? null : v; setVerdict(next); save(next); };
  const what = props.label ?? "this section";
  return (
    <div className={`review ${verdict === "APPROVED" ? "ok" : verdict === "CHANGES" ? "change" : ""}`}>
      <div className="review-row">
        <span className="muted" style={{ fontSize: 13, minWidth: 64 }}>{props.label ?? "This section"}</span>
        <button type="button" aria-pressed={verdict === "APPROVED"} className={`tick ${verdict === "APPROVED" ? "on ok" : ""}`} onClick={() => pick("APPROVED")}>✓ Looks good</button>
        <button type="button" aria-pressed={verdict === "CHANGES"} className={`tick ${verdict === "CHANGES" ? "on change" : ""}`} onClick={() => pick("CHANGES")}>✎ Needs changes</button>
        <span className="muted" style={{ fontSize: 12 }} aria-live="polite">{pending ? "Saving…" : saved ? "Saved" : ""}</span>
      </div>
      {(verdict === "CHANGES" || comment) && (
        <textarea rows={2} aria-label={`What would you change in ${what}?`} placeholder={verdict === "CHANGES" ? "What would you change? (wording, photos, colors, order…)" : "Any notes?"}
          autoFocus={verdict === "CHANGES" && !comment} value={comment}
          onChange={(e) => { setComment(e.target.value); setSaved(false); }}
          onBlur={() => comment !== (props.comment ?? "") && save(verdict)} />
      )}
    </div>
  );
}
