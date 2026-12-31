import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../app";
import { adminDb } from "./store";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Siberaga migration", () => {
  it("disables generation and history endpoints without contacting any provider", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const health = await request(app).get("/api/health").expect(200);
    expect(health.body.ai).toEqual({ provider: "disabled", configured: false });
    for (const path of ["/api/ai/tutor", "/api/ai/insight", "/api/me/ai/conversations"]) {
      const res = await request(app).post(path).send({}).expect(503);
      expect(res.body.code).toBe("AI_DISABLED");
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("re-reads the document on a Postgres serialization conflict", async () => {
    vi.stubEnv("STORE_KEY", "test-only");
    vi.stubEnv("SUPABASE_URL", "https://example.invalid");
    const slice = (revision: number) => Response.json([{revision, rows: [{ id: "one", body: {xp: revision} }]}]);
    const fetch = vi.fn().mockResolvedValueOnce(slice(1))
      .mockResolvedValueOnce(Response.json({ code: "40001" }, { status: 409 }))
      .mockResolvedValueOnce(slice(2)).mockResolvedValueOnce(Response.json({}));
    vi.stubGlobal("fetch", fetch);
    const ref = adminDb.collection("users").doc("one");
    await adminDb.runTransaction(async tx => {
      const snap = await tx.get(ref);
      tx.set(ref, { xp: snap.data()!.xp + 1 }, { merge: true });
    });
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({
      expected: { users: 2 },
      writes: [{ collection: "users", id: "one", type: "merge", body: { xp: 3 } }],
    });
  });
});
