// Email notifications: off without a Resend key, sent after the response when
// on, never to the person who made the change, and chat emails are throttled.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fakeDb } from "./helpers/fakeDb";

vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { fakeDb } = await import("./helpers/fakeDb");
  return { ...schema, db: fakeDb.db };
});

const notify = await import("../lib/notify");

const tutor = { id: "tutor-1", role: "tutor", email: "tutor@example.com", firstName: "Chloé", lastName: "J" };
const student = { id: "stu-1", role: "student", email: "sam@example.com", firstName: "Sam", lastName: "Lee" };
const parent = { id: "par-1", role: "parent", email: "pat@example.com", firstName: "Pat", lastName: "Lee" };

let fetchMock: ReturnType<typeof vi.fn>;

function sent(): { to: string[]; subject: string; text: string }[] {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));
}

/** Lets the setImmediate work and its awaited queries finish. */
async function flush() {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
}

beforeEach(() => {
  fakeDb.reset();
  notify.resetChatEmailThrottle();
  fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  process.env.RESEND_API_KEY = "re_test";
  process.env.APP_URL = "https://claritymathematics.com";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  delete process.env.RESEND_API_KEY;
});

describe("email notifications", () => {
  it("do nothing at all without RESEND_API_KEY", async () => {
    delete process.env.RESEND_API_KEY;
    notify.notifyAssignmentPosted({ assignedTo: student.id, title: "Quadratics", dueDate: null });
    await flush();
    expect(fakeDb.calls).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tell the tutor about a booking, with the lesson time", async () => {
    fakeDb.queue([student], [tutor]);
    notify.notifySessionBooked(
      { tutorId: tutor.id, studentId: student.id, scheduledAt: "2026-12-10T21:00:00Z", topic: "Algebra" },
      { request: false },
    );
    await flush();
    const [mail] = sent();
    expect(mail.to).toEqual(["tutor@example.com"]);
    expect(mail.subject).toContain("Sam Lee");
    expect(mail.text).toContain("Thursday, December 10 at 4:00 PM EST (Algebra)");
    expect(mail.text).toContain("https://claritymathematics.com/");
  });

  it("tell the family, not the tutor, when the tutor cancels", async () => {
    fakeDb.queue([tutor], [{ parentId: parent.id }], [student, parent]);
    notify.notifySessionChanged(
      { tutorId: tutor.id, studentId: student.id, scheduledAt: "2026-12-10T21:00:00Z" },
      "cancelled",
      tutor.id,
      true,
    );
    await flush();
    expect(sent().map((m) => m.to[0])).toEqual(["sam@example.com", "pat@example.com"]);
    expect(sent()[0].subject).toMatch(/^Lesson cancelled/);
  });

  it("don't email the parent who cancelled, but do tell the tutor and child", async () => {
    fakeDb.queue([parent], [{ parentId: parent.id }], [tutor, student, parent]);
    notify.notifySessionChanged(
      { tutorId: tutor.id, studentId: student.id, scheduledAt: "2026-12-10T21:00:00Z" },
      "cancelled",
      parent.id,
      false,
    );
    await flush();
    expect(sent().map((m) => m.to[0])).toEqual(["tutor@example.com", "sam@example.com"]);
  });

  it("send progress reports to the parents, not the student", async () => {
    fakeDb.queue([student], [{ parentId: parent.id }], [parent]);
    notify.notifyParentReport(student.id);
    await flush();
    expect(sent().map((m) => m.to[0])).toEqual(["pat@example.com"]);
  });

  it("escape names in the HTML", () => {
    const { html } = notify.renderEmail({ subject: "x", lines: ["<b>Sam</b>"], buttonText: "Go", path: "/" });
    expect(html).toContain("&lt;b&gt;Sam&lt;/b&gt;");
    expect(html).not.toContain("<b>Sam</b>");
  });

  it("wait before a chat email, skip readers, and send at most one an hour", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    const sentAt = new Date();
    const parts = [
      { userId: tutor.id, lastReadAt: sentAt },
      { userId: student.id, lastReadAt: null },
      { userId: parent.id, lastReadAt: new Date(sentAt.getTime() + 1000) },
    ];
    fakeDb.queue(parts, [tutor], [student]);
    notify.notifyChatMessage(7, tutor.id, sentAt);
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
    await flush();
    expect(sent().map((m) => m.to[0])).toEqual(["sam@example.com"]);

    // A second message a few minutes later doesn't send another email.
    fakeDb.queue(parts);
    notify.notifyChatMessage(7, tutor.id, new Date());
    await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("log, not throw, when Resend refuses", async () => {
    fetchMock.mockResolvedValueOnce(new Response("bad from", { status: 422 }));
    fakeDb.queue([student]);
    notify.notifyWorkReviewed({ title: "Quadratics" }, student.id);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
