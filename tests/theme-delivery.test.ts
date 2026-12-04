import { mkdtempSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../app/downloads/route";
import { getConfig } from "../src/core/config";
import { sentLog } from "../src/integrations/email/console";
import { runDueJobs } from "../src/jobs/queue";
import { approveConcepts, requestConcepts } from "../src/services/concepts";
import { handlePaymentEvent, startCheckout } from "../src/services/orders";
import { createPortalLink } from "../src/services/portal";
import { db, resetDb } from "./helpers";

const storage = mkdtempSync(join(tmpdir(), "delivery-"));
afterAll(() => { rmSync(storage, { recursive: true, force: true }); vi.unstubAllEnvs(); });

beforeEach(async () => {
  await resetDb();
  sentLog.length = 0;
  vi.stubEnv("TEMPLATE_PROVIDER", "wp-block-theme");
  vi.stubEnv("STORAGE_DIR", storage);
});

/** Buys the theme for a one-design client and returns the download link from the email. */
async function buyTheme() {
  const c = await db.client.create({ data: { businessName: "Bella Hair Studio", contactName: "Rosa", email: "rosa@bella.test", industry: "Hair salon", city: "Somerville" } });
  await requestConcepts(db, c.id, "owner", undefined, { count: 1 });
  await runDueJobs(db);
  await approveConcepts(db, c.id);
  await db.outboundMessage.deleteMany(); // the invite isn't what we're testing
  const { token } = await createPortalLink(db, c.id);
  const s = await startCheckout(db, token, "TEMPLATE_DOWNLOAD");
  await handlePaymentEvent(db, { type: "checkout.completed", checkoutId: s.checkoutId });
  await runDueJobs(db);
  const email = await db.outboundMessage.findFirstOrThrow({ where: { kind: "DELIVERY" } }).catch(() => db.outboundMessage.findFirstOrThrow());
  const url = email.body.match(/https?:\/\/\S+\/downloads\?\S+/)![0];
  return { client: c, url, checkoutId: s.checkoutId };
}

const download = (url: string) => GET(new Request(url.replace(getConfig().appUrl, "http://localhost")));

describe("theme delivery", () => {
  it("the real builder is the default on Vercel; the stub only locally", () => {
    expect(getConfig({ VERCEL: "1" } as any).providers.templates).toBe("wp-block-theme");
    expect(getConfig({} as any).providers.templates).toBe("fake");
  });

  it("the buyer's link downloads a real WordPress theme, even after the server's temporary files are gone", async () => {
    const { url } = await buyTheme();
    const first = await download(url);
    expect(first.status).toBe(200);
    expect(first.headers.get("content-type")).toBe("application/zip");
    const bytes = Buffer.from(await first.arrayBuffer());
    expect(bytes.subarray(0, 2).toString()).toBe("PK");
    expect(bytes.toString("latin1")).toContain("style.css");

    // On Vercel, /tmp is wiped between instances: the zip is rebuilt from the database, byte for byte.
    const concept = await db.concept.findFirstOrThrow();
    unlinkSync(join(storage, concept.packagePath!));
    const again = await download(url);
    expect(again.status).toBe(200);
    expect(Buffer.from(await again.arrayBuffer()).equals(bytes)).toBe(true);

    // A tampered link is refused.
    expect((await download(url.replace(/sig=[^&]+/, "sig=nope"))).status).toBe(403);
  });

  it("stops working once the order is refunded", async () => {
    const { url, checkoutId } = await buyTheme();
    await handlePaymentEvent(db, { type: "payment.refunded", checkoutId, full: true, amountCents: 49_900 });
    const res = await download(url);
    expect(res.status).toBe(403);
    expect(await res.text()).toMatch(/no longer active/);
  });
});
