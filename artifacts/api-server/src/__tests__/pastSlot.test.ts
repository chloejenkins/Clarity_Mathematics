// A slot in the past is refused: only upcoming slots are listed, so it would
// be saved but never shown (usually AM picked instead of PM).
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { fakeDb } from "./helpers/fakeDb";
import { testApp, tutorA } from "./helpers/testApp";

vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { fakeDb } = await import("./helpers/fakeDb");
  return { ...schema, db: fakeDb.db };
});

const availabilityRouter = (await import("../routes/availability")).default;

beforeEach(() => fakeDb.reset());

describe("POST /api/availability", () => {
  it("refuses a time that has already passed and saves nothing", async () => {
    const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const res = await request(testApp(availabilityRouter, tutorA))
      .post("/api/availability")
      .send([{ startsAt: past, durationMinutes: 60 }]);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("SLOT_IN_PAST");
    expect(fakeDb.writes()).toEqual([]);
  });

  it("saves an upcoming time", async () => {
    const soon = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    fakeDb.queue([{ id: 1 }]);
    const res = await request(testApp(availabilityRouter, tutorA))
      .post("/api/availability")
      .send([{ startsAt: soon, durationMinutes: 60 }]);
    expect(res.status).toBe(201);
    expect(fakeDb.writes()).toEqual(["insert"]);
  });
});
