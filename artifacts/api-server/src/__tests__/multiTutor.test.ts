// With more than one tutor, the places that need "the" tutor must land on the
// owner (the first tutor account), and every family pays the owner's one
// lesson price whichever tutor teaches.
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { fakeDb } from "./helpers/fakeDb";
import { testApp, tutorA, tutorB, studentB } from "./helpers/testApp";

vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { fakeDb } = await import("./helpers/fakeDb");
  return { ...schema, db: fakeDb.db };
});

const paymentsRouter = (await import("../routes/payments")).default;

beforeEach(() => fakeDb.reset());

// tutorA plays the owner throughout.
const owner = { id: tutorA.id, role: "tutor", hourlyRate: 80 };

describe("lesson price", () => {
  it("bills a lesson taught by another tutor at the owner's price", async () => {
    fakeDb.queue(
      [{
        id: 7,
        tutorId: tutorB.id,
        studentId: studentB.id,
        status: "approved",
        durationMinutes: 60,
        scheduledAt: new Date(Date.now() - 48 * 3_600_000),
      }], // student's sessions
      [], // no existing charges
      [owner], // owner
      [{ id: 1 }], // free session is an earlier one
      [], // insert
      [], // student's charges
    );
    const res = await request(testApp(paymentsRouter, studentB)).get("/api/payments");
    expect(res.status).toBe(200);
    expect(fakeDb.payloads[0]).toEqual([
      expect.objectContaining({ sessionId: 7, tutorId: tutorB.id, amount: 80 }),
    ]);
  });

  it("shows every tutor the owner's price", async () => {
    fakeDb.queue([owner]);
    const res = await request(testApp(paymentsRouter, tutorB)).get("/api/payments/settings");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ hourlyRate: 80 });
  });

  it("lets the owner change the price", async () => {
    fakeDb.queue([owner], []);
    const res = await request(testApp(paymentsRouter, tutorA))
      .put("/api/payments/settings").send({ hourlyRate: 90 });
    expect(res.status).toBe(200);
    expect(fakeDb.payloads[0]).toEqual({ hourlyRate: 90 });
  });

  it("doesn't let another tutor change the price", async () => {
    fakeDb.queue([owner]);
    const res = await request(testApp(paymentsRouter, tutorB))
      .put("/api/payments/settings").send({ hourlyRate: 10 });
    expect(res.status).toBe(403);
    expect(fakeDb.writes()).toHaveLength(0);
  });
});
