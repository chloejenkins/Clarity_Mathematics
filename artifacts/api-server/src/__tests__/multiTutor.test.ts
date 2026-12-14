// With more than one tutor, the places that need "the" tutor must land on the
// owner (the first tutor account), and every family pays the owner's one
// lesson price whichever tutor teaches, straight to their own tutor.
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { fakeDb } from "./helpers/fakeDb";
import { testApp, tutorA, tutorB, studentA, studentB } from "./helpers/testApp";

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

const teamRouter = (await import("../routes/team")).default;
const usersRouter = (await import("../routes/users")).default;
const availabilityRouter = (await import("../routes/availability")).default;

const parentB = { id: "parent-b", role: "parent", tutorId: tutorA.id } as unknown as typeof tutorA;
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000);

describe("owner pages", () => {
  it("are closed to other tutors", async () => {
    fakeDb.queue([owner]);
    const res = await request(testApp(teamRouter, tutorB)).get("/api/team");
    expect(res.status).toBe(403);
  });

  it("show every tutor's students and lessons to the owner", async () => {
    fakeDb.queue(
      [owner],
      [
        { ...owner, firstName: "Chloe", createdAt: new Date("2026-01-01") },
        { id: tutorB.id, role: "tutor", firstName: "Sam", createdAt: new Date("2026-06-01") },
        { id: studentA.id, role: "student", firstName: "Ann", tutorId: tutorA.id },
        { id: studentB.id, role: "student", firstName: "Ben", tutorId: tutorB.id, tutorApprovedAt: null },
      ],
      [
        { id: 1, tutorId: tutorB.id, studentId: studentB.id, status: "approved", durationMinutes: 60, scheduledAt: inDays(2) },
      ],
    );
    const res = await request(testApp(teamRouter, tutorA)).get("/api/team");
    expect(res.status).toBe(200);
    expect(res.body.tutors.map((t: { name: string; studentCount: number }) => [t.name, t.studentCount]))
      .toEqual([["Chloe", 1], ["Sam", 1]]);
    expect(res.body.students.find((s: { id: string }) => s.id === studentB.id))
      .toMatchObject({ tutorName: "Sam", needsApproval: true });
    expect(res.body.upcoming).toEqual([expect.objectContaining({ tutorName: "Sam", studentName: "Ben" })]);
  });

  it("move a student to another tutor and ask for a parent's OK again", async () => {
    fakeDb.queue(
      [owner],
      [{ id: studentA.id, role: "student", tutorId: tutorA.id }],
      [{ id: tutorB.id, role: "tutor" }],
      [],
    );
    const res = await request(testApp(teamRouter, tutorA))
      .put(`/api/team/students/${studentA.id}/tutor`).send({ tutorId: tutorB.id });
    expect(res.status).toBe(200);
    expect(fakeDb.payloads[0]).toEqual({ tutorId: tutorB.id, tutorApprovedAt: null, tutorApprovedBy: null });
  });

  it("add up hours and earnings per tutor for the month, leaving out cancelled and future lessons", async () => {
    const lastMonth = new Date();
    lastMonth.setUTCDate(15);
    lastMonth.setUTCMonth(lastMonth.getUTCMonth() - 1);
    const month = lastMonth.toISOString().slice(0, 7);
    fakeDb.queue(
      [owner],
      [
        { ...owner, firstName: "Chloe", createdAt: new Date("2026-01-01") },
        { id: tutorB.id, role: "tutor", firstName: "Sam", createdAt: new Date("2026-06-01") },
      ],
      [
        { id: 1, tutorId: tutorB.id, studentId: "s1", status: "completed", durationMinutes: 60, scheduledAt: lastMonth },
        { id: 2, tutorId: tutorB.id, studentId: "s1", status: "approved", durationMinutes: 90, scheduledAt: lastMonth },
        { id: 3, tutorId: tutorB.id, studentId: "s1", status: "cancelled", durationMinutes: 60, scheduledAt: lastMonth },
        { id: 4, tutorId: tutorA.id, studentId: "s2", status: "approved", durationMinutes: 60, scheduledAt: inDays(40) },
      ],
      // Both taught lessons already have charges.
      [{ sessionId: 1 }, { sessionId: 2 }],
      [
        { sessionId: 1, tutorId: tutorB.id, amount: 80, status: "received" },
        { sessionId: 2, tutorId: tutorB.id, amount: 120, status: "sent" },
        { sessionId: 3, tutorId: tutorB.id, amount: 40, status: "due" }, // late-cancel fee
      ],
    );
    const res = await request(testApp(teamRouter, tutorA)).get(`/api/team/pay-report?month=${month}`);
    expect(res.status).toBe(200);
    expect(res.body.tutors).toEqual([
      { tutorId: tutorA.id, tutorName: "Chloe", lessons: 0, hours: 0, earned: 0, paid: 0, unpaid: 0 },
      { tutorId: tutorB.id, tutorName: "Sam", lessons: 2, hours: 2.5, earned: 240, paid: 80, unpaid: 160 },
    ]);
  });
});

describe("tutor profiles shown to families", () => {
  it("leave out contact details and the last name", async () => {
    fakeDb.queue(
      [{ id: tutorB.id, role: "tutor", firstName: "Sam", lastName: "Rivera", email: "sam@example.com", tutorGrade: "11th grade", payVenmo: "sam-r" }],
      [owner],
    );
    const res = await request(testApp(usersRouter, studentB)).get("/api/users/tutors");
    expect(res.body).toEqual([{
      id: tutorB.id, name: "Sam R.", profileImageUrl: null, grade: "11th grade", subjects: null, bio: null, isOwner: false,
    }]);
  });

  it("leave out a new tutor until they have a profile and pay details", async () => {
    const noPay = { id: "user_tutor_c", role: "tutor", firstName: "Kim", tutorBio: "Hi" };
    const noProfile = { id: "user_tutor_d", role: "tutor", firstName: "Lee", payZelle: "lee@example.com" };
    fakeDb.queue([owner, noPay, noProfile], [owner]);
    const res = await request(testApp(usersRouter, studentB)).get("/api/users/tutors");
    expect(res.body.map((t: { id: string }) => t.id)).toEqual([owner.id]);
  });
});

describe("parent approval of a tutor", () => {
  it("only a linked parent can give it", async () => {
    fakeDb.queue([]); // no linked children
    const res = await request(testApp(usersRouter, parentB)).post(`/api/users/${studentB.id}/approve-tutor`);
    expect(res.status).toBe(403);
    expect(fakeDb.writes()).toHaveLength(0);
  });

  it("is recorded for a linked parent", async () => {
    fakeDb.queue([{ studentId: studentB.id }], []);
    const res = await request(testApp(usersRouter, parentB)).post(`/api/users/${studentB.id}/approve-tutor`);
    expect(res.status).toBe(200);
    expect(fakeDb.payloads[0]).toMatchObject({ tutorApprovedBy: parentB.id });
  });
});

describe("booking with a tutor who isn't the owner", () => {
  const slot = { id: 9, tutorId: tutorB.id, startsAt: inDays(2), durationMinutes: 60, isBooked: "false", topic: null };

  it("is refused for a student until a parent approves", async () => {
    fakeDb.queue([slot], [{ id: studentB.id, tutorId: tutorB.id, tutorApprovedAt: null }], [owner]);
    const res = await request(testApp(availabilityRouter, studentB)).post("/api/availability/9/book").send({});
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("TUTOR_NOT_APPROVED");
    expect(fakeDb.writes()).toHaveLength(0);
  });

  it("works once a parent approved", async () => {
    fakeDb.queue(
      [slot],
      [{ id: studentB.id, tutorId: tutorB.id, tutorApprovedAt: hoursAgo(1) }],
      [owner],
      [{ id: 5, tutorId: tutorB.id, studentId: studentB.id }],
      [],
    );
    const res = await request(testApp(availabilityRouter, studentB)).post("/api/availability/9/book").send({});
    expect(res.status).toBe(201);
  });

  it("is refused for a time with a different tutor", async () => {
    fakeDb.queue([{ ...slot, tutorId: tutorA.id }], [{ id: studentB.id, tutorId: tutorB.id, tutorApprovedAt: hoursAgo(1) }], [owner]);
    const res = await request(testApp(availabilityRouter, studentB)).post("/api/availability/9/book").send({});
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("OTHER_TUTOR");
  });

  it("shows a student only their own tutor's open times", async () => {
    fakeDb.queue(
      [
        { id: 1, tutorId: tutorA.id, startsAt: inDays(1), isBooked: "false" },
        { id: 2, tutorId: tutorB.id, startsAt: inDays(1), isBooked: "false" },
      ],
      [{ id: tutorB.id, firstName: "Sam" }],
    );
    const res = await request(testApp(availabilityRouter, studentB)).get("/api/availability");
    expect(res.body.map((s: { id: number }) => s.id)).toEqual([2]);
  });
});

describe("paying tutors directly", () => {
  it("lets only the lesson's own tutor confirm a payment, not the owner", async () => {
    fakeDb.queue([{ id: 4, tutorId: tutorB.id, status: "sent" }]);
    const res = await request(testApp(paymentsRouter, tutorA)).post("/api/payments/4/mark-received");
    expect(res.status).toBe(403);
    expect(fakeDb.writes()).toHaveLength(0);
  });

  it("lets a tutor who isn't the owner confirm their own family's payment", async () => {
    fakeDb.queue([{ id: 4, tutorId: tutorB.id, status: "sent" }], [{ id: 4, status: "received" }]);
    const res = await request(testApp(paymentsRouter, tutorB)).post("/api/payments/4/mark-received");
    expect(res.status).toBe(200);
    expect(fakeDb.payloads[0]).toMatchObject({ status: "received" });
  });

  it("shows a family their own tutor's pay details", async () => {
    fakeDb.queue(
      [owner],
      [{ id: studentA.id, role: "student", tutorId: tutorB.id }],
      [],
      [{ id: tutorB.id, role: "tutor", firstName: "Sam", lastName: "Rivera", payVenmo: "sam-r", payZelle: null, payGreenlight: null }],
    );
    const res = await request(testApp(paymentsRouter, studentA)).get("/api/payments/methods");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { tutorId: tutorB.id, tutorName: "Sam R.", venmo: "sam-r", zelle: null, greenlight: null },
    ]);
  });

  it("falls back to the owner's old details until she adds her own", async () => {
    fakeDb.queue([owner], [{ ...owner, firstName: "Chloe" }]);
    const res = await request(testApp(paymentsRouter, tutorA)).get("/api/payments/methods");
    expect(res.body[0].venmo).toBe("Chloe-Jenkins-46");
  });

  it("saves a tutor's pay details, dropping a leading @ and blanks", async () => {
    const res = await request(testApp(paymentsRouter, tutorB))
      .put("/api/payments/my-methods")
      .send({ venmo: "@sam-r", zelle: "  ", greenlight: "https://gl.me/u/abc" });
    expect(res.status).toBe(200);
    expect(fakeDb.payloads[0]).toEqual({ payVenmo: "sam-r", payZelle: null, payGreenlight: "https://gl.me/u/abc" });
  });

  it("refuses a Greenlight link that isn't https", async () => {
    const res = await request(testApp(paymentsRouter, tutorB))
      .put("/api/payments/my-methods")
      .send({ venmo: null, zelle: null, greenlight: "javascript:alert(1)" });
    expect(res.status).toBe(400);
    expect(fakeDb.writes()).toHaveLength(0);
  });

  it("refuses pay details from a student", async () => {
    const res = await request(testApp(paymentsRouter, studentA)).put("/api/payments/my-methods").send({ venmo: "x" });
    expect(res.status).toBe(403);
  });
});
