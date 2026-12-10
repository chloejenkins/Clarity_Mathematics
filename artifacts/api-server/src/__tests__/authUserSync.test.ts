// GET /api/auth/user keeps the role stored in Clerk in line with this
// database, which decides. An account last used with another copy of the
// site (Clerk says "tutor", no row here) must go back to "pending" so the
// person is sent through onboarding instead of a tutor screen that can't save.
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { fakeDb } from "./helpers/fakeDb";

const clerk = vi.hoisted(() => ({
  publicMetadata: {} as Record<string, unknown>,
  updates: [] as Record<string, unknown>[],
}));

vi.mock("@clerk/express", () => ({
  getAuth: () => ({ userId: "user_1" }),
  clerkClient: {
    users: {
      getUser: async () => ({
        username: null,
        firstName: "Sam",
        lastName: null,
        imageUrl: null,
        emailAddresses: [{ emailAddress: "sam@example.com" }],
        publicMetadata: clerk.publicMetadata,
      }),
      updateUserMetadata: async (_id: string, params: { publicMetadata: Record<string, unknown> }) => {
        clerk.updates.push(params.publicMetadata);
        return {};
      },
    },
  },
}));

vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { fakeDb } = await import("./helpers/fakeDb");
  return { ...schema, db: fakeDb.db };
});

const authRouter = (await import("../routes/auth")).default;

function app() {
  const a = express();
  a.use("/api", authRouter);
  return a;
}

const row = (role: string, tutorId: string | null = null) => ({
  id: "user_1", username: null, firstName: "Sam", lastName: null, profileImageUrl: null, role, tutorId,
});

beforeEach(() => {
  fakeDb.reset();
  clerk.updates.length = 0;
  clerk.publicMetadata = {};
});

describe("GET /api/auth/user", () => {
  it("creates a pending row and resets a stale tutor role in Clerk", async () => {
    clerk.publicMetadata = { role: "tutor" };
    fakeDb.queue([], [row("pending")]);
    const res = await request(app()).get("/api/auth/user");
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe("pending");
    expect(fakeDb.writes()).toEqual(["insert"]);
    expect(clerk.updates).toEqual([{ role: "pending", tutorId: null }]);
  });

  it("copies the database role and tutor into Clerk when they differ", async () => {
    clerk.publicMetadata = { role: "tutor" };
    fakeDb.queue([row("student", "tutor-a")]);
    const res = await request(app()).get("/api/auth/user");
    expect(res.body.user.role).toBe("student");
    expect(clerk.updates).toEqual([{ role: "student", tutorId: "tutor-a" }]);
  });

  it("leaves Clerk alone when it already matches", async () => {
    clerk.publicMetadata = { role: "student", tutorId: "tutor-a" };
    fakeDb.queue([row("student", "tutor-a")]);
    await request(app()).get("/api/auth/user");
    expect(clerk.updates).toEqual([]);
    expect(fakeDb.writes()).toEqual([]);
  });
});
