// The owner's view of the whole business: every tutor, every student and who
// teaches them, upcoming lessons across all tutors, and each tutor's monthly
// earnings (families pay tutors directly; the owner takes no cut).
// Only the owner (the first tutor account) can use these.
import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { db, usersTable, tutoringSessionsTable, paymentsTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { ensurePayments } from "../lib/billing";
import { z } from "zod";
import { ownerTutor, needsTutorApproval } from "../lib/owner";

const router: IRouter = Router();

type UserRow = typeof usersTable.$inferSelect;
type SessionRow = typeof tutoringSessionsTable.$inferSelect;

const TIME_ZONE = process.env.APP_TIMEZONE ?? "America/New_York";

function fullName(u: UserRow | undefined): string {
  if (!u) return "Unknown";
  return [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || u.email || "User";
}

/** "2026-12" for a date, in the business's time zone. */
export function monthKey(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit" })
    .formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  return `${y}-${m}`;
}

/** A lesson the tutor actually taught: done, or booked and already over. */
export function wasTaught(s: SessionRow, now: number): boolean {
  if (s.status === "completed") return true;
  if (s.status !== "approved" || !s.scheduledAt) return false;
  const end = new Date(s.scheduledAt).getTime() + (s.durationMinutes ?? 60) * 60_000;
  return end <= now;
}

async function requireOwner(req: Request, res: Response, next: NextFunction) {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (req.user.role !== "tutor") { res.status(403).json({ error: "Owner only" }); return; }
  const owner = await ownerTutor();
  if (owner?.id !== req.user.id) { res.status(403).json({ error: "Owner only" }); return; }
  res.locals.owner = owner;
  next();
}

// GET /team
router.get("/team", requireOwner, async (_req: Request, res: Response) => {
  const owner = res.locals.owner as UserRow;
  const [users, sessions] = await Promise.all([
    db.select().from(usersTable),
    db.select().from(tutoringSessionsTable),
  ]);
  const userMap = new Map(users.map((u) => [u.id, u]));
  const now = Date.now();
  const thisMonth = monthKey(new Date(now));
  const tutorOf = (u: UserRow) => u.tutorId ?? owner.id;

  const tutors = users
    .filter((u) => u.role === "tutor")
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  // Students, plus parents who book as the family account for a young child.
  const bookedAsSelf = new Set(sessions.map((s) => s.studentId));
  const students = users.filter((u) => u.role === "student" || (u.role === "parent" && bookedAsSelf.has(u.id)));

  const upcoming = sessions
    .filter((s) => s.scheduledAt && new Date(s.scheduledAt).getTime() > now)
    .filter((s) => s.status === "approved" || s.status === "pending")
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());

  res.json({
    tutors: tutors.map((t) => {
      const taughtThisMonth = sessions.filter(
        (s) => (s.tutorId ?? owner.id) === t.id && wasTaught(s, now) && monthKey(new Date(s.scheduledAt)) === thisMonth,
      );
      return {
        id: t.id,
        name: fullName(t),
        email: t.email ?? null,
        profileImageUrl: t.profileImageUrl ?? null,
        isOwner: t.id === owner.id,
        hasProfile: Boolean(t.tutorGrade || t.tutorSubjects || t.tutorBio),
        studentCount: students.filter((s) => tutorOf(s) === t.id).length,
        upcomingCount: upcoming.filter((s) => (s.tutorId ?? owner.id) === t.id).length,
        hoursThisMonth: taughtThisMonth.reduce((sum, s) => sum + (s.durationMinutes ?? 60), 0) / 60,
      };
    }),
    students: students
      .map((s) => ({
        id: s.id,
        name: fullName(s),
        role: s.role,
        tutorId: tutorOf(s),
        tutorName: fullName(userMap.get(tutorOf(s))),
        needsApproval: needsTutorApproval(s, owner.id),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    upcoming: upcoming.slice(0, 50).map((s) => ({
      id: s.id,
      scheduledAt: s.scheduledAt,
      durationMinutes: s.durationMinutes,
      status: s.status,
      tutorId: s.tutorId ?? owner.id,
      tutorName: fullName(userMap.get(s.tutorId ?? owner.id)),
      studentName: fullName(userMap.get(s.studentId)),
    })),
  });
});

const AssignBody = z.object({ tutorId: z.string().min(1) });

// PUT /team/students/:id/tutor, move a student to another tutor. Lessons
// already booked stay with the tutor who has them. A parent has to approve
// the new tutor (unless it's the owner) before the next booking.
router.put("/team/students/:id/tutor", requireOwner, async (req: Request, res: Response) => {
  const parsed = AssignBody.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ error: "Choose a tutor" }); return; }
  const studentId = String(req.params.id);

  const [student] = await db.select().from(usersTable).where(eq(usersTable.id, studentId)).limit(1);
  if (!student || (student.role !== "student" && student.role !== "parent")) {
    res.status(404).json({ error: "Student not found" });
    return;
  }
  const [tutor] = await db.select().from(usersTable).where(eq(usersTable.id, parsed.data.tutorId)).limit(1);
  if (!tutor || tutor.role !== "tutor") { res.status(400).json({ error: "Unknown tutor" }); return; }

  if (student.tutorId === tutor.id) { res.json({ success: true }); return; }
  await db
    .update(usersTable)
    .set({ tutorId: tutor.id, tutorApprovedAt: null, tutorApprovedBy: null })
    .where(eq(usersTable.id, studentId));
  res.json({ success: true });
});

const MonthQuery = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

// GET /team/pay-report?month=YYYY-MM, each tutor's lessons, hours and
// earnings for the month. Earnings are what families were charged for that
// month's lessons, including late-cancel and no-show fees; the money goes
// straight to the tutor.
router.get("/team/pay-report", requireOwner, async (req: Request, res: Response) => {
  const owner = res.locals.owner as UserRow;
  const month = MonthQuery.safeParse(req.query.month ?? monthKey(new Date()));
  if (!month.success) { res.status(400).json({ error: "month must look like 2026-12" }); return; }

  const [users, sessions] = await Promise.all([
    db.select().from(usersTable),
    db.select().from(tutoringSessionsTable),
  ]);
  const userMap = new Map(users.map((u) => [u.id, u]));
  const now = Date.now();

  const inMonth = sessions.filter((s) => s.scheduledAt && monthKey(new Date(s.scheduledAt)) === month.data);
  // Charges are created the first time anyone opens Payments after a
  // lesson; make sure this month's exist before adding them up.
  await ensurePayments(inMonth);
  const charges = inMonth.length
    ? await db.select().from(paymentsTable).where(inArray(paymentsTable.sessionId, inMonth.map((s) => s.id)))
    : [];

  const lessons = inMonth
    .filter((s) => wasTaught(s, now))
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
    .map((s) => ({
      sessionId: s.id,
      scheduledAt: s.scheduledAt,
      durationMinutes: s.durationMinutes ?? 60,
      tutorId: s.tutorId ?? owner.id,
      tutorName: fullName(userMap.get(s.tutorId ?? owner.id)),
      studentName: fullName(userMap.get(s.studentId)),
    }));

  const tutors = users
    .filter((u) => u.role === "tutor")
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .map((t) => {
      const mine = lessons.filter((l) => l.tutorId === t.id);
      const myCharges = charges.filter((c) => c.tutorId === t.id && c.status !== "void");
      const total = (list: typeof myCharges) => list.reduce((sum, c) => sum + c.amount, 0);
      return {
        tutorId: t.id,
        tutorName: fullName(t),
        lessons: mine.length,
        hours: mine.reduce((sum, l) => sum + l.durationMinutes, 0) / 60,
        earned: total(myCharges),
        paid: total(myCharges.filter((c) => c.status !== "due" && c.status !== "sent")),
        unpaid: total(myCharges.filter((c) => c.status === "due" || c.status === "sent")),
      };
    });

  res.json({ month: month.data, tutors, lessons });
});

export default router;
