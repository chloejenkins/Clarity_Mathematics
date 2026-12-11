import { Router, type IRouter, type Request, type Response } from "express";
import { db, usersTable } from "@workspace/db";
import { availabilitySlotsTable, tutoringSessionsTable } from "@workspace/db/schema";
import { eq, gte, asc, and, inArray } from "drizzle-orm";
import { z } from "zod";
import { linkedStudentIds } from "../lib/family";
import { notifySessionBooked } from "../lib/notify";
import { ownerTutor, needsTutorApproval } from "../lib/owner";

const router: IRouter = Router();

const BookBody = z.object({
  topic: z.string().optional(),
  studentId: z.string().optional(),
});

const CreateSlotBody = z.object({
  startsAt: z.string().min(1, "Date/time required"),
  durationMinutes: z.coerce.number().min(15).max(240).default(60),
  topic: z.string().optional(),
});

// GET /api/availability, list slots
// Tutors see their own; students and parents see the open times of their own
// tutor (a parent: the tutors of all their children), with tutor info.
router.get("/availability", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }

  const now = new Date();

  if (req.user.role === "tutor") {
    const slots = await db
      .select()
      .from(availabilitySlotsTable)
      .where(and(
        eq(availabilitySlotsTable.tutorId, req.user.id),
        gte(availabilitySlotsTable.startsAt, now),
      ))
      .orderBy(asc(availabilitySlotsTable.startsAt));
    res.json(slots);
    return;
  }

  // Which tutors this family works with. Someone with no tutor yet gets the owner.
  const familyTutorIds = new Set<string>();
  if (req.user.tutorId) familyTutorIds.add(req.user.tutorId);
  if (req.user.role === "parent") {
    const children = await linkedStudentIds(req.user.id);
    if (children.length) {
      const rows = await db
        .select({ tutorId: usersTable.tutorId })
        .from(usersTable)
        .where(inArray(usersTable.id, children));
      rows.forEach((r) => r.tutorId && familyTutorIds.add(r.tutorId));
    }
  }
  if (familyTutorIds.size === 0) {
    const owner = await ownerTutor();
    if (owner) familyTutorIds.add(owner.id);
  }

  const allSlots = await db
    .select()
    .from(availabilitySlotsTable)
    .where(and(
      eq(availabilitySlotsTable.isBooked, "false"),
      gte(availabilitySlotsTable.startsAt, now),
    ))
    .orderBy(asc(availabilitySlotsTable.startsAt));
  const slots = allSlots.filter((s) => !s.tutorId || familyTutorIds.has(s.tutorId));

  // Fetch tutor info for each unique tutorId
  const tutorIds = [...new Set(slots.map(s => s.tutorId).filter(Boolean) as string[])];
  const tutors = tutorIds.length
    ? await db.select().from(usersTable).then(rows => rows.filter(r => tutorIds.includes(r.id)))
    : [];
  const tutorMap = new Map(tutors.map(t => [t.id, t]));

  const enriched = slots.map(slot => {
    const tutor = slot.tutorId ? tutorMap.get(slot.tutorId) : null;
    return {
      ...slot,
      tutorName: tutor
        ? `${tutor.firstName ?? ""} ${tutor.lastName ?? ""}`.trim() || tutor.username || "Tutor"
        : "Tutor",
      tutorProfileImageUrl: tutor?.profileImageUrl ?? null,
    };
  });

  res.json(enriched);
});

// POST /api/availability, tutor creates slots
router.post("/availability", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (req.user.role !== "tutor") { res.status(403).json({ error: "Only tutors can create slots" }); return; }

  const bodyArray = Array.isArray(req.body) ? req.body : [req.body];
  const parsed = z.array(CreateSlotBody).safeParse(bodyArray);
  if (!parsed.success) { res.status(400).json({ error: "Invalid slot data", details: parsed.error.issues }); return; }
  // Only upcoming slots are ever listed, so a past one would be saved but
  // never seen (usually AM picked instead of PM).
  const now = Date.now();
  for (const s of parsed.data) {
    const t = new Date(s.startsAt).getTime();
    if (Number.isNaN(t)) { res.status(400).json({ error: "Invalid date" }); return; }
    if (t <= now) { res.status(400).json({ error: "That time has already passed", code: "SLOT_IN_PAST" }); return; }
  }

  const inserted = await db
    .insert(availabilitySlotsTable)
    .values(parsed.data.map(s => ({
      tutorId: req.user.id,
      startsAt: new Date(s.startsAt),
      durationMinutes: s.durationMinutes,
      topic: s.topic ?? null,
      isBooked: "false",
    })))
    .returning();

  res.status(201).json(inserted);
});

// DELETE /api/availability/:id, tutor removes an unbooked slot
router.delete("/availability/:id", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (req.user.role !== "tutor") { res.status(403).json({ error: "Only tutors can delete slots" }); return; }

  const id = Number(req.params.id);
  const [slot] = await db.select().from(availabilitySlotsTable).where(eq(availabilitySlotsTable.id, id)).limit(1);
  if (!slot) { res.status(404).json({ error: "Slot not found" }); return; }
  if (slot.tutorId !== req.user.id) { res.status(403).json({ error: "You can only delete your own slots" }); return; }
  if (slot.isBooked === "true") { res.status(400).json({ error: "Cannot delete a booked slot" }); return; }

  await db.delete(availabilitySlotsTable).where(eq(availabilitySlotsTable.id, id));
  res.json({ success: true });
});

// POST /api/availability/:id/book, student or parent books a slot
router.post("/availability/:id/book", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (req.user.role !== "student" && req.user.role !== "parent") {
    res.status(403).json({ error: "Only students or parents can book slots" });
    return;
  }

  const id = Number(req.params.id);
  const [slot] = await db.select().from(availabilitySlotsTable).where(eq(availabilitySlotsTable.id, id)).limit(1);
  if (!slot) { res.status(404).json({ error: "Slot not found" }); return; }
  if (slot.isBooked === "true") { res.status(409).json({ error: "This slot is already booked" }); return; }

  const body = BookBody.safeParse(req.body ?? {});
  if (!body.success) { res.status(400).json({ error: "Invalid request body" }); return; }
  const { topic, studentId: requestedStudentId } = body.data;

  // A session belongs to the student who attends it. When a parent books,
  // file it under the child they picked, or their only linked child, so the
  // child sees it and charges and notes land on the right person. A parent
  // with no linked child books as the family account themselves.
  let studentId = req.user.id;
  if (req.user.role === "parent") {
    const children = await linkedStudentIds(req.user.id);
    if (requestedStudentId && requestedStudentId !== req.user.id) {
      if (!children.includes(requestedStudentId)) {
        res.status(403).json({ error: "You can only book for your linked children" });
        return;
      }
      studentId = requestedStudentId;
    } else if (!requestedStudentId && children.length === 1) {
      studentId = children[0];
    } else if (!requestedStudentId && children.length > 1) {
      res.status(400).json({ error: "Choose which child this session is for", code: "CHOOSE_CHILD" });
      return;
    }
  } else if (requestedStudentId && requestedStudentId !== req.user.id) {
    res.status(403).json({ error: "Students can only book for themselves" });
    return;
  }

  // The time must be with the student's own tutor, and a tutor other than the
  // owner needs a parent's OK first. A parent booking is that OK.
  const [student] = await db.select().from(usersTable).where(eq(usersTable.id, studentId)).limit(1);
  const owner = await ownerTutor();
  const studentTutorId = student?.tutorId ?? owner?.id;
  if (slot.tutorId && studentTutorId && slot.tutorId !== studentTutorId) {
    res.status(403).json({ error: "This time is with a different tutor", code: "OTHER_TUTOR" });
    return;
  }
  if (student && needsTutorApproval(student, owner?.id)) {
    if (req.user.role !== "parent") {
      res.status(403).json({
        error: "A parent needs to approve your tutor before you can book. Ask them to sign in and approve.",
        code: "TUTOR_NOT_APPROVED",
      });
      return;
    }
    await db
      .update(usersTable)
      .set({ tutorApprovedAt: new Date(), tutorApprovedBy: req.user.id })
      .where(eq(usersTable.id, studentId));
  }

  const [session] = await db
    .insert(tutoringSessionsTable)
    .values({
      tutorId: slot.tutorId ?? null,
      studentId,
      scheduledAt: slot.startsAt,
      durationMinutes: slot.durationMinutes,
      topic: topic ?? slot.topic ?? null,
      status: "approved",
    })
    .returning();

  await db
    .update(availabilitySlotsTable)
    .set({ isBooked: "true", bookedByStudentId: studentId, sessionId: session.id })
    .where(eq(availabilitySlotsTable.id, id));

  notifySessionBooked(session, { request: false });
  res.status(201).json({ session, slotId: id });
});

export default router;
