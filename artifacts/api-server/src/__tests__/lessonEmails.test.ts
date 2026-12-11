// Booking confirmations for families, Google Calendar links, and the
// "lesson in an hour" reminder.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fakeDb } from "./helpers/fakeDb";

vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { fakeDb } = await import("./helpers/fakeDb");
  return { ...schema, db: fakeDb.db };
});

const notify = await import("../lib/notify");

const tutor = { id: "tutor-1", role: "tutor", email: "tutor@example.com", firstName: "Chloé", lastName: "Jenkins" };
const student = { id: "stu-1", role: "student", email: "sam@example.com", firstName: "Sam", lastName: "Lee" };
const parent = { id: "par-1", role: "parent", email: "pat@example.com", firstName: "Pat", lastName: "Lee" };

let fetchMock: ReturnType<typeof vi.fn>;

function sent(): { to: string[]; subject: string; text: string; html: string }[] {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));
}

const decoded = (s: string) => decodeURIComponent(s.replace(/\+/g, " "));

async function flush() {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
}

beforeEach(() => {
  fakeDb.reset();
  fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  process.env.RESEND_API_KEY = "re_test";
  process.env.APP_URL = "https://claritymathematics.com";
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.RESEND_API_KEY;
});

const lesson = { tutorId: tutor.id, studentId: student.id, scheduledAt: "2026-12-10T21:00:00Z", durationMinutes: 60, topic: "Algebra" };

describe("Google Calendar links", () => {
  it("fill in the title and the lesson's start and end in UTC", () => {
    const url = new URL(notify.googleCalendarUrl({ title: "Math lesson with Sam Lee", scheduledAt: "2026-12-10T21:00:00Z", durationMinutes: 90 }));
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("Math lesson with Sam Lee");
    expect(url.searchParams.get("dates")).toBe("20261210T210000Z/20261210T223000Z");
    expect(url.searchParams.has("location")).toBe(false);
  });
});

describe("booking emails", () => {
  it("tell the tutor and the whole family, each with a calendar link", async () => {
    fakeDb.queue([student], [tutor], [{ parentId: parent.id }], [student, parent]);
    notify.notifySessionBooked(lesson, { request: false });
    await flush();
    const mails = sent();
    expect(mails.map((m) => m.to[0])).toEqual(["tutor@example.com", "sam@example.com", "pat@example.com"]);
    expect(mails[0].text).toContain("Add to Google Calendar: https://calendar.google.com/");
    expect(decoded(mails[0].text)).toContain("Math lesson with Sam Lee (Algebra)");
    expect(mails[1].subject).toMatch(/^Lesson booked/);
    expect(mails[1].text).toContain("Your lesson with Chloé Jenkins on Thursday, December 10 at 4:00 PM EST (Algebra) is booked.");
    expect(decoded(mails[1].text)).toContain("Math lesson with Chloé Jenkins (Algebra)");
    expect(mails[2].text).toContain("Sam Lee's lesson with Chloé Jenkins");
    expect(mails[1].html).toContain("Add to Google Calendar</a>");
  });

  it("tell the family a request was sent, without a calendar link yet", async () => {
    fakeDb.queue([student], [tutor], [], [student]);
    notify.notifySessionBooked(lesson, { request: true });
    await flush();
    const mails = sent();
    expect(mails.map((m) => m.to[0])).toEqual(["tutor@example.com", "sam@example.com"]);
    expect(mails[1].subject).toMatch(/^Lesson request sent/);
    expect(mails[1].text).not.toContain("Google Calendar");
  });

  it("add a calendar link when the tutor confirms a request", async () => {
    fakeDb.queue([tutor], [{ parentId: parent.id }], [student, parent]);
    notify.notifySessionChanged(lesson, "approved", tutor.id, true);
    await flush();
    const mails = sent();
    expect(mails.map((m) => m.to[0])).toEqual(["sam@example.com", "pat@example.com"]);
    expect(decoded(mails[0].text)).toContain("Math lesson with Chloé Jenkins");
  });
});

describe("lesson reminders", () => {
  it("claim due lessons in one update and email the student and parents", async () => {
    const due = { id: 5, ...lesson, scheduledAt: new Date("2026-12-10T21:00:00Z"), status: "approved" };
    fakeDb.queue([due], [tutor], [{ parentId: parent.id }], [student, parent]);
    const count = await notify.sendDueLessonReminders(new Date("2026-12-10T20:00:00Z"));
    expect(count).toBe(1);
    expect(fakeDb.calls[0]).toBe("update");
    expect(fakeDb.payloads[0]).toEqual({ reminderSentAt: new Date("2026-12-10T20:00:00Z") });
    const mails = sent();
    expect(mails.map((m) => m.to[0])).toEqual(["sam@example.com", "pat@example.com"]);
    expect(mails[0].subject).toBe("Reminder: lesson at 4:00 PM EST");
    expect(mails[0].text).toContain("Your lesson with Chloé Jenkins starts in about an hour");
    expect(mails[1].text).toContain("Sam Lee's lesson");
  });

  it("send nothing when no lesson is due", async () => {
    fakeDb.queue([]);
    expect(await notify.sendDueLessonReminders()).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("do nothing at all without RESEND_API_KEY", async () => {
    delete process.env.RESEND_API_KEY;
    expect(await notify.sendDueLessonReminders()).toBe(0);
    expect(fakeDb.calls).toEqual([]);
  });
});
