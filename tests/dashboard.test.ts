import { describe, expect, it } from "vitest";
import { TRACK, dailyTotals, eventActivity, feedTime, feedbackActivity, greeting, mergeActivity, move, sparkPoints, trackIndex } from "../app/admin/dashboard";
import { TRANSITIONS } from "../src/pipeline/stages";

const client = { businessName: "Bergen Plumbing Co" };
const ev = (type: string, mins: number, clientId = "c1") => ({ type, clientId, client, createdAt: new Date(Date.UTC(2026, 11, 4, 15, 0) - mins * 60000) });

describe("dashboard progress track", () => {
  it("puts every working stage on the track in pipeline order", () => {
    expect(trackIndex("NEW")).toBe(0);
    expect(trackIndex("DELIVERED")).toBe(TRACK.length - 1);
    expect(trackIndex("PAID")).toBeGreaterThan(trackIndex("CHECKOUT_STARTED"));
    expect(trackIndex("ON_HOLD")).toBe(-1);
    // Every stage a transition leads to is either on the track or a paused stage.
    for (const { to } of Object.values(TRANSITIONS)) expect(trackIndex(to) >= 0 || ["ON_HOLD", "LOST"].includes(to)).toBe(true);
  });
  it("says whose move it is", () => {
    expect(move("CONCEPTS_IN_REVIEW").who).toBe("you");
    expect(move("INVITED").who).toBe("client");
    expect(move("FULFILLING").who).toBe("auto");
    expect(move("SOMETHING_ELSE").who).toBe("off");
  });
});

describe("dashboard activity feed", () => {
  it("words events plainly and hides queue noise", () => {
    expect(eventActivity(ev("PAYMENT_CONFIRMED", 1))).toMatchObject({ text: "paid", tone: "money", clientName: "Bergen Plumbing Co" });
    expect(eventActivity(ev("JOB_QUEUED", 1))).toBeNull();
    expect(eventActivity(ev("SOME_NEW_THING", 1))?.text).toBe("some new thing");
  });
  it("words section feedback with the client's note", () => {
    const a = feedbackActivity({
      updatedAt: new Date(), clientId: "c1", client, concept: { name: "Main Street" }, section: { title: "Hero" },
      verdict: "CHANGES", comment: "Use the van photo", targetLabel: null, rating: null,
    });
    expect(a.text).toBe("asked for changes to Hero on Main Street");
    expect(a.quote).toBe("Use the van photo");
  });
  it("keeps one busy client from filling the feed", () => {
    const busy = ["PAYMENT_CONFIRMED", "CHECKOUT_CREATED", "FAVORITE_CHOSEN", "PORTAL_ACTIVITY", "INVITE_SENT"].map((t, i) => eventActivity(ev(t, i)));
    const out = mergeActivity([...busy, eventActivity(ev("IMPORTED", 30, "c2"))]);
    expect(out.map((a) => a.text)).toEqual(["paid", "started checkout", "picked a favorite design", "was added"]);
  });
  it("lists newest first and collapses repeats", () => {
    const out = mergeActivity([ev("RESEARCH_FAILED", 1), ev("RESEARCH_FAILED", 3), ev("IMPORTED", 5), ev("RESEARCH_FAILED", 2, "c2"), ev("JOB_QUEUED", 0)].map(eventActivity));
    expect(out.map((a) => [a.clientId, a.text])).toEqual([
      ["c1", "couldn't read their current site"], ["c2", "couldn't read their current site"], ["c1", "was added"],
    ]);
  });
});

describe("dashboard time and trends", () => {
  const now = new Date("2026-12-04T15:04:00Z"); // 10:04 am in New Jersey
  it("greets and stamps times in the agency's time zone", () => {
    expect(greeting(now)).toBe("Good morning");
    expect(greeting(new Date("2026-12-04T23:00:00Z"))).toBe("Good evening");
    expect(feedTime(new Date("2026-12-04T14:42:00Z"), now)).toBe("9:42 am");
    expect(feedTime(new Date("2026-12-03T20:00:00Z"), now)).toBe("Yesterday");
    expect(feedTime(new Date("2026-12-01T20:00:00Z"), now)).toBe("Dec 1");
  });
  it("builds a running sales total and fits it in a box", () => {
    const line = dailyTotals([{ at: new Date("2026-12-02T12:00:00Z"), cents: 99_900 }, { at: new Date("2025-01-01"), cents: 5 }], now, 30);
    expect(line).toHaveLength(31);
    expect(line[0]).toBe(0);
    expect(line.at(-1)).toBe(99_900);
    const pts = sparkPoints(line, 72, 26).split(" ");
    expect(pts[0]).toBe("0,24");
    expect(pts.at(-1)).toBe("72,2");
  });
});
