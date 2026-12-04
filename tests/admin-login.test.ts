import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { middleware } from "../middleware";

afterEach(() => vi.unstubAllEnvs());

const req = (pass: string | null, ip: string) => new NextRequest("http://localhost/admin", {
  headers: { "x-real-ip": ip, ...(pass === null ? {} : { authorization: `Basic ${btoa(`admin:${pass}`)}` }) },
});

describe("admin login", () => {
  it("lets the right password in, with no-store and noindex headers", () => {
    vi.stubEnv("ADMIN_PASSWORD", "correct horse: battery");
    const res = middleware(req("correct horse: battery", "1.1.1.1"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-robots-tag")).toMatch(/noindex/);
    expect(res.headers.get("cache-control")).toMatch(/no-store/);
    expect(middleware(req(null, "1.1.1.1")).status).toBe(401);
  });

  it("locks an address out after 10 wrong passwords, without affecting anyone else", () => {
    vi.stubEnv("ADMIN_PASSWORD", "right");
    for (let i = 0; i < 10; i++) expect(middleware(req(`wrong${i}`, "6.6.6.6")).status).toBe(401);
    expect(middleware(req("wrong", "6.6.6.6")).status).toBe(429);
    expect(middleware(req("right", "6.6.6.6")).status).toBe(429); // even the right one, until it cools off
    expect(middleware(req("right", "2.2.2.2")).status).toBe(200);
  });
});
