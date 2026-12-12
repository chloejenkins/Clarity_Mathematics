import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { db, paymentsTable, tutoringSessionsTable, usersTable } from "@workspace/db";
import { eq, inArray, desc } from "drizzle-orm";
import { z } from "zod";
import { ensurePayments } from "../lib/billing";
import { linkedStudentIds, isSelfOrLinkedParent } from "../lib/family";
import { ownerTutor, tutorDisplayName } from "../lib/owner";

const router: IRouter = Router();

const DEFAULT_RATE = 40;

type UserRow = typeof usersTable.$inferSelect;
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
    tutorId: p.tutorId,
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
    // Families pay each tutor directly, so every tutor (the owner too) sees
    // only the charges for their own lessons. The owner's overview of every
    // tutor's earnings is on the Team page.
    const sessions = await db.select().from(tutoringSessionsTable);
    await ensurePayments(sessions);
    const rows = await db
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
  // Families pay their tutor directly, so only that tutor confirms it.
  if (p.tutorId !== req.user!.id) { res.status(403).json({ error: "Only the student's tutor can confirm this" }); return; }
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
  // Families pay their tutor directly, so only that tutor confirms it.
  if (p.tutorId !== req.user!.id) { res.status(403).json({ error: "Only the student's tutor can confirm this" }); return; }
  const [updated] = await db
    .update(paymentsTable)
    .set({ status: "refunded", refundDue: 0 })
    .where(eq(paymentsTable.id, id))
    .returning();
  res.json(updated);
});

// How families pay each tutor. Until the owner fills in her own, families
// see the details she used before every tutor had their own.
const OWNER_DEFAULT_METHODS = {
  venmo: "Chloe-Jenkins-46",
  zelle: "chloejenkins@claritymathematics.com",
  greenlight: "https://gl.me/u/CrLTqrkrCvKZ",
};

function payMethods(t: UserRow, ownerId: string | undefined) {
  if (t.id === ownerId && !t.payVenmo && !t.payZelle && !t.payGreenlight) return OWNER_DEFAULT_METHODS;
  return { venmo: t.payVenmo ?? null, zelle: t.payZelle ?? null, greenlight: t.payGreenlight ?? null };
}

// GET /payments/methods: a tutor gets their own; a student or parent gets
// those of each tutor they have, or have charges from.
router.get("/payments/methods", requireAuth, async (req: Request, res: Response) => {
  const owner = await ownerTutor();
  let tutorIds: string[];
  if (req.user!.role === "tutor") {
    tutorIds = [req.user!.id];
  } else {
    const studentIds = req.user!.role === "parent"
      ? Array.from(new Set([req.user!.id, ...(await linkedStudentIds(req.user!.id))]))
      : [req.user!.id];
    const [students, charges] = await Promise.all([
      db.select().from(usersTable).where(inArray(usersTable.id, studentIds)),
      db.select({ tutorId: paymentsTable.tutorId }).from(paymentsTable).where(inArray(paymentsTable.studentId, studentIds)),
    ]);
    const assigned = students.map((s) => s.tutorId ?? owner?.id);
    tutorIds = Array.from(new Set([...assigned, ...charges.map((c) => c.tutorId)].filter((v): v is string => Boolean(v))));
  }
  if (tutorIds.length === 0) { res.json([]); return; }
  const tutors = await db.select().from(usersTable).where(inArray(usersTable.id, tutorIds));
  res.json(
    tutors
      .filter((t) => t.role === "tutor")
      .map((t) => ({ tutorId: t.id, tutorName: tutorDisplayName(t), ...payMethods(t, owner?.id) })),
  );
});

const blankToNull = (v: string | null | undefined) => (v && v.trim().length > 0 ? v.trim() : null);
const PayMethodsBody = z.object({
  venmo: z.string().max(60).nullable().optional()
    .transform((v) => blankToNull(v?.replace(/^\s*@/, "")))
    .refine((v) => v === null || /^[A-Za-z0-9_-]+$/.test(v), "Venmo username can only have letters, numbers, - and _"),
  zelle: z.string().max(120).nullable().optional().transform(blankToNull),
  greenlight: z.string().max(200).nullable().optional().transform(blankToNull)
    .refine((v) => v === null || /^https:\/\/[^\s]+$/.test(v), "Greenlight link must start with https://"),
});

// PUT /payments/my-methods: a tutor sets how their families pay them.
router.put("/payments/my-methods", requireAuth, async (req: Request, res: Response) => {
  if (req.user!.role !== "tutor") { res.status(403).json({ error: "Tutors only" }); return; }
  const parsed = PayMethodsBody.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid payment details" });
    return;
  }
  const { venmo, zelle, greenlight } = parsed.data;
  await db
    .update(usersTable)
    .set({ payVenmo: venmo, payZelle: zelle, payGreenlight: greenlight })
    .where(eq(usersTable.id, req.user!.id));
  res.json({ venmo, zelle, greenlight });
});

// Lesson price settings. There is one price for the whole business, stored
// as the owner's rate; only the owner can change it. Each tutor keeps all of
// what their families pay them.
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
