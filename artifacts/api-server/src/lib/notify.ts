import { db, usersTable, parentStudentLinksTable, conversationParticipantsTable } from "@workspace/db";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { logger } from "./logger";

// Email notifications, sent through Resend (https://resend.com).
//
// Off unless RESEND_API_KEY is set, so local dev, tests and the demo preview
// never send email. Settings:
//   RESEND_API_KEY  API key from Resend
//   EMAIL_FROM      sender, e.g. "Clarity Mathematics <notifications@mail.claritymathematics.com>"
//                   (its domain must be verified in Resend)
//   APP_URL         site address used in links (default https://claritymathematics.com)
//   APP_TIMEZONE    time zone for lesson times in emails (default America/New_York)
//
// Every notify* function returns immediately and does its work after the
// response has gone out. A failed email is logged and never fails the request.

type UserRow = typeof usersTable.$inferSelect;

export function emailEnabled(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

function appUrl(path: string): string {
  const base = (process.env.APP_URL ?? "https://claritymathematics.com").replace(/\/+$/, "");
  return `${base}${path}`;
}

export function displayName(u: Pick<UserRow, "firstName" | "lastName" | "username"> | undefined): string {
  if (!u) return "Someone";
  return `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.username || "Someone";
}

export function formatLessonTime(when: Date | string): string {
  const d = new Date(when);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: process.env.APP_TIMEZONE ?? "America/New_York",
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(d);
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export interface EmailContent {
  subject: string;
  /** One or two short plain sentences. */
  lines: string[];
  buttonText: string;
  path: string;
}

export function renderEmail(c: EmailContent): { html: string; text: string } {
  const url = appUrl(c.path);
  const paragraphs = c.lines
    .map((l) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#1d1d1f">${escapeHtml(l)}</p>`)
    .join("");
  const html =
    `<!doctype html><html><body style="margin:0;padding:24px;background:#f5f5f7;` +
    `font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">` +
    `<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px">` +
    `<p style="margin:0 0 18px;font-size:13px;font-weight:600;color:#6e6e73">Clarity Mathematics</p>` +
    paragraphs +
    `<p style="margin:22px 0 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#0071e3;` +
    `color:#ffffff;text-decoration:none;font-size:15px;font-weight:500;padding:10px 18px;border-radius:980px">` +
    `${escapeHtml(c.buttonText)}</a></p></div>` +
    `<p style="max-width:480px;margin:14px auto 0;font-size:12px;color:#86868b;text-align:center">` +
    `You're getting this because you have a Clarity Mathematics account.</p></body></html>`;
  const text = `${c.lines.join("\n\n")}\n\n${c.buttonText}: ${url}\n`;
  return { html, text };
}

/** Sends one email per address. Throws on a Resend error. */
export async function sendEmail(to: string[], content: EmailContent): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key || to.length === 0) return;
  const from = process.env.EMAIL_FROM ?? "Clarity Mathematics <notifications@claritymathematics.com>";
  const { html, text } = renderEmail(content);
  for (const address of to) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [address], subject: content.subject, html, text }),
    });
    if (!res.ok) {
      throw new Error(`Resend returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
  }
}

/** Runs `work` after the current request, logging (never throwing) failures. */
function later(kind: string, work: () => Promise<void>, delayMs = 0): void {
  if (!emailEnabled()) return;
  const run = () => {
    work().catch((err) => logger.error({ err, kind }, "Email notification failed"));
  };
  if (delayMs > 0) setTimeout(run, delayMs).unref();
  else setImmediate(run);
}

async function usersByIds(ids: (string | null | undefined)[]): Promise<UserRow[]> {
  const unique = [...new Set(ids.filter((v): v is string => Boolean(v)))];
  if (unique.length === 0) return [];
  return db.select().from(usersTable).where(inArray(usersTable.id, unique));
}

/** The student plus every parent with an approved link to them. */
async function familyIds(studentId: string): Promise<string[]> {
  const links = await db
    .select({ parentId: parentStudentLinksTable.parentId })
    .from(parentStudentLinksTable)
    .where(and(
      eq(parentStudentLinksTable.studentId, studentId),
      eq(parentStudentLinksTable.status, "approved"),
      isNotNull(parentStudentLinksTable.parentId),
    ));
  return [studentId, ...links.map((l) => l.parentId)];
}

function emailsOf(users: UserRow[], exceptId?: string): string[] {
  return users.filter((u) => u.id !== exceptId && u.email).map((u) => u.email!);
}

interface SessionLike {
  tutorId: string | null;
  studentId: string;
  scheduledAt: Date | string;
  topic?: string | null;
}

/** A family booked one of the tutor's open times, or asked for a new time. */
export function notifySessionBooked(session: SessionLike, opts: { request: boolean }): void {
  later("session-booked", async () => {
    const [student, tutor] = await Promise.all([usersByIds([session.studentId]), usersByIds([session.tutorId])]);
    const who = displayName(student[0]);
    const when = formatLessonTime(session.scheduledAt);
    const topic = session.topic ? ` (${session.topic})` : "";
    await sendEmail(emailsOf(tutor), opts.request
      ? {
          subject: `Lesson request from ${who}`,
          lines: [`${who} asked for a lesson on ${when}${topic}.`, "Approve or decline it on your schedule."],
          buttonText: "Open schedule",
          path: "/",
        }
      : {
          subject: `New booking: ${who}, ${when}`,
          lines: [`${who} booked a lesson on ${when}${topic}.`],
          buttonText: "Open schedule",
          path: "/",
        });
  });
}

/** A session was approved, cancelled or moved. Tells the side that didn't make the change. */
export function notifySessionChanged(
  session: SessionLike,
  change: "approved" | "cancelled" | "rescheduled",
  actorId: string,
  actorIsTutor: boolean,
): void {
  later("session-changed", async () => {
    const when = formatLessonTime(session.scheduledAt);
    const actor = (await usersByIds([actorId]))[0];
    const who = displayName(actor);
    let recipients: UserRow[];
    if (actorIsTutor) {
      recipients = await usersByIds(await familyIds(session.studentId));
    } else {
      // The tutor, plus the rest of the family (a parent cancelling tells the child too).
      recipients = await usersByIds([session.tutorId, ...(await familyIds(session.studentId))]);
    }
    const subject =
      change === "approved" ? `Lesson confirmed: ${when}`
      : change === "cancelled" ? `Lesson cancelled: ${when}`
      : `Lesson moved to ${when}`;
    const line =
      change === "approved" ? `${who} confirmed the lesson on ${when}.`
      : change === "cancelled" ? `${who} cancelled the lesson on ${when}.`
      : `${who} moved a lesson to ${when}.`;
    await sendEmail(emailsOf(recipients, actorId), { subject, lines: [line], buttonText: "Open schedule", path: "/" });
  });
}

/** The tutor set new homework. */
export function notifyAssignmentPosted(a: { assignedTo: string | null; title: string; dueDate: Date | string | null }): void {
  later("assignment-posted", async () => {
    if (!a.assignedTo) return;
    const recipients = await usersByIds([a.assignedTo]);
    const due = a.dueDate ? ` It's due ${formatLessonTime(a.dueDate)}.` : "";
    await sendEmail(emailsOf(recipients), {
      subject: `New homework: ${a.title}`,
      lines: [`You have new homework: "${a.title}".${due}`],
      buttonText: "Open homework",
      path: "/assignments",
    });
  });
}

/** A student handed in work. */
export function notifyWorkHandedIn(a: { tutorId: string | null; title: string }, studentId: string): void {
  later("work-handed-in", async () => {
    const [student, tutor] = await Promise.all([usersByIds([studentId]), usersByIds([a.tutorId])]);
    const who = displayName(student[0]);
    await sendEmail(emailsOf(tutor), {
      subject: `${who} handed in "${a.title}"`,
      lines: [`${who} handed in "${a.title}". It's waiting for your review.`],
      buttonText: "Review it",
      path: "/assignments",
    });
  });
}

/** The tutor reviewed a student's work. */
export function notifyWorkReviewed(a: { title: string }, studentId: string): void {
  later("work-reviewed", async () => {
    await sendEmail(emailsOf(await usersByIds([studentId])), {
      subject: `Feedback on "${a.title}"`,
      lines: [`Your tutor reviewed "${a.title}" and left feedback.`],
      buttonText: "See feedback",
      path: "/assignments",
    });
  });
}

/** The tutor wrote a progress report. Goes to the student's parents (or the parent the report is about). */
export function notifyParentReport(studentId: string): void {
  later("parent-report", async () => {
    const [subject] = await usersByIds([studentId]);
    if (!subject) return;
    let recipients: UserRow[];
    if (subject.role === "parent") {
      recipients = [subject];
    } else {
      const ids = (await familyIds(studentId)).filter((id) => id !== studentId);
      recipients = await usersByIds(ids);
    }
    await sendEmail(emailsOf(recipients), {
      subject: `New progress report for ${displayName(subject)}`,
      lines: [`There's a new progress report for ${displayName(subject)}.`],
      buttonText: "Read the report",
      path: "/parent-feedback",
    });
  });
}

// Chat emails wait a couple of minutes, so someone with the chat open (who
// reads the message straight away) doesn't also get an email.
const CHAT_EMAIL_DELAY_MS = 2 * 60 * 1000;
// At most one chat email per person per conversation in this window, so a
// back-and-forth doesn't flood anyone's inbox.
const CHAT_EMAIL_GAP_MS = 60 * 60 * 1000;
const lastChatEmail = new Map<string, number>();

/** Someone sent a chat message. Emails the other participants, throttled. */
export function notifyChatMessage(conversationId: number, senderId: string, sentAt: Date): void {
  later("chat-message", async () => {
    const parts = await db
      .select()
      .from(conversationParticipantsTable)
      .where(eq(conversationParticipantsTable.conversationId, conversationId));
    const now = Date.now();
    const due = parts.filter((p) => {
      if (p.userId === senderId) return false;
      // Already read up to this message (e.g. has the chat open): no email.
      if (p.lastReadAt && new Date(p.lastReadAt).getTime() >= sentAt.getTime()) return false;
      const last = lastChatEmail.get(`${conversationId}:${p.userId}`);
      return !last || now - last >= CHAT_EMAIL_GAP_MS;
    });
    if (due.length === 0) return;
    const [sender] = await usersByIds([senderId]);
    const recipients = await usersByIds(due.map((p) => p.userId));
    for (const p of due) lastChatEmail.set(`${conversationId}:${p.userId}`, now);
    const who = displayName(sender);
    await sendEmail(emailsOf(recipients, senderId), {
      subject: `New message from ${who}`,
      lines: [`${who} sent you a message on Clarity.`],
      buttonText: "Open chat",
      path: "/chat",
    });
  }, CHAT_EMAIL_DELAY_MS);
}

/** For tests. */
export function resetChatEmailThrottle(): void {
  lastChatEmail.clear();
}
