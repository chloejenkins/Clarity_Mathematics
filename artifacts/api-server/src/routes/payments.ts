import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { db, paymentsTable, tutoringSessionsTable, usersTable } from "@workspace/db";
import { eq, inArray, desc } from "drizzle-orm";
import { z } from "zod";
import { freeSessionId, FREE_SESSION_DESCRIPTION } from "../lib/billing";
import { linkedStudentIds, isSelfOrLinkedParent } from "../lib/family";
import { ownerTutor, isOwner } from "../lib/owner";

const router: IRouter = Router();

const DEFAULT_RATE = 40;

type UserRow = typeof usersTable.$inferSelect;
type SessionRow = typeof tutoringSessionsTable.$inferSelect;
type PaymentRow = typeof paymentsTable.$inferSelect;

function displayName(u: UserRow | undefined): string {
  if (!u) return "Unknown";
  return `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.username || u.email || "User";
}

// Guarantees req.user for the handlers below (hence the `req.user!`s).
function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  next();
}


/**
 * Ensure a payment row exists for each past, booked session in the set.
 * Idempotent, only creates charges that don't exist yet. The student's earliest
 * session is free (matches the "first session free" policy).
 */
async function ensurePayments(sessions: SessionRow[]) {
  const now = Date.now();
  // Only booked sessions are billed: a request the tutor never approved, or a
  // cancelled session, never becomes a charge.
  const billable = sessions.filter(
    (s) =>
      s.studentId &&
      s.scheduledAt &&
      new Date(s.scheduledAt).getTime() < now &&
      (s.status === "approved" || s.status === "completed"),
  );
  if (billable.length === 0) return;

  const have = new Set(
    (
      await db
        .select({ sessionId: paymentsTable.sessionId })
        .from(paymentsTable)
        .where(inArray(paymentsTable.sessionId, billable.map((s) => s.id)))
    ).map((r) => r.sessionId),
  );
  const missing = billable.filter((s) => !have.has(s.id));
  if (missing.length === 0) return;

  // Every family pays the same price whichever tutor teaches: the owner's
  // rate. A lesson with no tutor on it is billed to the owner.
  const owner = await ownerTutor();
  if (!owner) return; // no tutor to bill on behalf of
  const rate = owner.hourlyRate ?? DEFAULT_RATE;

  // Earliest non-cancelled session per student → free.
  const firstByStudent = new Map<string, number>();
  for (const sid of new Set(missing.map((s) => s.studentId))) {
    const first = await freeSessionId(sid);
    if (first !== undefined) firstByStudent.set(sid, first);
  }

  const rows = missing.map((s) => {
    const isFirst = firstByStudent.get(s.studentId) === s.id;
    const amount = isFirst ? 0 : Math.max(0, Math.round(((s.durationMinutes ?? 60) / 60) * rate));
    return {
      tutorId: s.tutorId ?? owner.id,
      studentId: s.studentId,
      sessionId: s.id,
      amount,
      description: isFirst ? FREE_SESSION_DESCRIPTION : (s.topic || "Tutoring session"),
      status: amount === 0 ? "received" : "due",
      receivedAt: amount === 0 ? new Date() : null,
    };
  });
  // Another request may have billed some of these sessions since we looked.
  await db.insert(paymentsTable).values(rows).onConflictDoNothing({ target: paymentsTable.sessionId });
}

async function hydrate(rows: PaymentRow[]) {
  if (rows.length === 0) return [];
  const [users, sessions] = await Promise.all([
    db.select().from(usersTable),
    db.select().from(tutoringSessionsTable),
  ]);
  const userMap = new Map(users.map((u) => [u.id, u]));
  const sessionMap = new Map(sessions.map((s) => [s.id, s]));
  return rows.map((p) => ({
    id: p.id,
    amount: p.amount,
    description: p.description,
    status: p.status,
    refundDue: p.refundDue,
    studentId: p.studentId,
    studentName: displayName(userMap.get(p.studentId)),
    tutorName: displayName(userMap.get(p.tutorId)),
    sessionDate: p.sessionId ? sessionMap.get(p.sessionId)?.scheduledAt ?? null : null,
    createdAt: p.createdAt,
    sentAt: p.sentAt,
    receivedAt: p.receivedAt,
  }));
}

// GET /payments, reconciles then returns the caller's charges.
router.get("/payments", requireAuth, async (req: Request, res: Response) => {
  if (req.user!.role === "tutor") {
    const sessions = await db.select().from(tutoringSessionsTable);
    await ensurePayments(sessions);
    // Payments all go to the owner, who sees every charge. Other tutors see
    // the charges for their own lessons.
    const owner = await ownerTutor();
    const rows = owner?.id === req.user!.id
      ? await db.select().from(paymentsTable).orderBy(desc(paymentsTable.createdAt))
      : await db
        .select()
        .from(paymentsTable)
        .where(eq(paymentsTable.tutorId, req.user!.id))
        .orderBy(desc(paymentsTable.createdAt));
    res.json(await hydrate(rows));
  } else if (req.user!.role === "parent") {
    // Parents see (and can pay) their linked children's charges, plus their
    // own, for a parent acting as the family account for a young child.
    const ids = Array.from(new Set([req.user!.id, ...(await linkedStudentIds(req.user!.id))]));
    const sessions = await db
      .select()
      .from(tutoringSessionsTable)
      .where(inArray(tutoringSessionsTable.studentId, ids));
    await ensurePayments(sessions);
    const rows = await db
      .select()
      .from(paymentsTable)
      .where(inArray(paymentsTable.studentId, ids))
      .orderBy(desc(paymentsTable.createdAt));
    res.json(await hydrate(rows));
  } else {
    const sessions = await db
      .select()
      .from(tutoringSessionsTable)
      .where(eq(tutoringSessionsTable.studentId, req.user!.id));
    await ensurePayments(sessions);
    const rows = await db
      .select()
      .from(paymentsTable)
      .where(eq(paymentsTable.studentId, req.user!.id))
      .orderBy(desc(paymentsTable.createdAt));
    res.json(await hydrate(rows));
  }
});

// Student marks a charge as paid (sent) → awaits tutor confirmation.
router.post("/payments/:id/mark-sent", requireAuth, async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const [p] = await db.select().from(paymentsTable).where(eq(paymentsTable.id, id)).limit(1);
  if (!p) { res.status(404).json({ error: "Not found" }); return; }
  if (!(await isSelfOrLinkedParent(req.user!, p.studentId))) { res.status(403).json({ error: "Forbidden" }); return; }
  // Only an unpaid charge can be marked as sent. Otherwise a family could
  // flip a payment the tutor already confirmed back to "awaiting confirmation".
  if (p.status !== "due") {
    res.status(409).json({ error: "This charge isn't awaiting payment" });
    return;
  }
  const [updated] = await db
    .update(paymentsTable)
    .set({ status: "sent", sentAt: new Date() })
    .where(eq(paymentsTable.id, id))
    .returning();
  res.json(updated);
});

// Tutor confirms a payment was received.
router.post("/payments/:id/mark-received", requireAuth, async (req: Request, res: Response) => {
  if (req.user!.role !== "tutor") { res.status(403).json({ error: "Tutors only" }); return; }
  const id = Number(req.params.id);
  const [p] = await db.select().from(paymentsTable).where(eq(paymentsTable.id, id)).limit(1);
  if (!p) { res.status(404).json({ error: "Not found" }); return; }
  // Money goes to the owner, so only the owner confirms it.
  if (!(await isOwner(req.user!.id))) { res.status(403).json({ error: "Only the owner can confirm payments" }); return; }
  const [updated] = await db
    .update(paymentsTable)
    .set({ status: "received", receivedAt: new Date() })
    .where(eq(paymentsTable.id, id))
    .returning();
  res.json(updated);
});

// Tutor confirms they've sent a refund back to the student.
router.post("/payments/:id/mark-refunded", requireAuth, async (req: Request, res: Response) => {
  if (req.user!.role !== "tutor") { res.status(403).json({ error: "Tutors only" }); return; }
  const id = Number(req.params.id);
  const [p] = await db.select().from(paymentsTable).where(eq(paymentsTable.id, id)).limit(1);
  if (!p) { res.status(404).json({ error: "Not found" }); return; }
  // Money goes to the owner, so only the owner confirms it.
  if (!(await isOwner(req.user!.id))) { res.status(403).json({ error: "Only the owner can confirm payments" }); return; }
  const [updated] = await db
    .update(paymentsTable)
    .set({ status: "refunded", refundDue: 0 })
    .where(eq(paymentsTable.id, id))
    .returning();
  res.json(updated);
});

// Lesson price settings. There is one price for the whole business, stored
// as the owner's rate; only the owner can change it.
router.get("/payments/settings", requireAuth, async (_req: Request, res: Response) => {
  const owner = await ownerTutor();
  res.json({ hourlyRate: owner?.hourlyRate ?? DEFAULT_RATE });
});

const RateBody = z.object({ hourlyRate: z.number().int().min(0).max(100000) });
router.put("/payments/settings", requireAuth, async (req: Request, res: Response) => {
  if (req.user!.role !== "tutor") { res.status(403).json({ error: "Tutors only" }); return; }
  const parsed = RateBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "hourlyRate must be a whole number" }); return; }
  const owner = await ownerTutor();
  if (owner?.id !== req.user!.id) { res.status(403).json({ error: "Only the owner can change the lesson price" }); return; }
  await db
    .update(usersTable)
    .set({ hourlyRate: parsed.data.hourlyRate })
    .where(eq(usersTable.id, req.user!.id));
  res.json({ hourlyRate: parsed.data.hourlyRate });
});

export default router;
