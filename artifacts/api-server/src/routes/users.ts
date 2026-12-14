import { Router, type IRouter, type Request, type Response } from "express";
import { db, usersTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { ListUsersResponse } from "@workspace/api-zod";
import { contactIdsFor } from "../lib/contacts";
import { linkedStudentIds } from "../lib/family";
import { ownerTutor, publicTutorProfile, needsTutorApproval, isReadyForFamilies } from "../lib/owner";
import { z } from "zod";
import { getAuth } from "@clerk/express";

const router: IRouter = Router();

// GET /users, only the people the caller is actually related to (their tutor,
// their students, and linked parents/children). NOT the entire user base.
router.get("/users", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const ids = await contactIdsFor(req.user);

  const rows = await db
    .select()
    .from(usersTable)
    .where(inArray(usersTable.id, [...ids]));
  res.json(ListUsersResponse.parse(rows));
});

// Tutor profiles for families choosing a tutor during sign-up. Only first name, last initial, photo,
// grade, subjects and a short bio: never contact details or location.
// A new tutor is listed only once they're ready for families: a profile to read, and a way to be
// paid. The owner is always listed.
router.get("/users/tutors", async (req: Request, res: Response) => {
  // Someone mid sign-up has a Clerk session but no row here yet.
  if (!req.isAuthenticated() && !getAuth(req).userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const tutors = await db.select().from(usersTable).where(eq(usersTable.role, "tutor"));
  const owner = await ownerTutor();
  res.json(tutors.filter((t) => t.id === owner?.id || isReadyForFamilies(t)).map((t) => publicTutorProfile(t, owner?.id)));
});

// A tutor's own profile, to edit.
router.get("/users/me/tutor-profile", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (req.user.role !== "tutor") { res.status(403).json({ error: "Tutors only" }); return; }
  const [me] = await db.select().from(usersTable).where(eq(usersTable.id, req.user.id)).limit(1);
  if (!me) { res.status(404).json({ error: "Not found" }); return; }
  const owner = await ownerTutor();
  res.json(publicTutorProfile(me, owner?.id));
});

const TutorProfileBody = z.object({
  grade: z.string().trim().max(40).nullable().optional(),
  subjects: z.string().trim().max(200).nullable().optional(),
  bio: z.string().trim().max(600).nullable().optional(),
});

router.put("/users/me/tutor-profile", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (req.user.role !== "tutor") { res.status(403).json({ error: "Tutors only" }); return; }
  const parsed = TutorProfileBody.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ error: "Invalid profile" }); return; }
  const blank = (v: string | null | undefined) => (v && v.length > 0 ? v : null);
  const [me] = await db
    .update(usersTable)
    .set({
      tutorGrade: blank(parsed.data.grade),
      tutorSubjects: blank(parsed.data.subjects),
      tutorBio: blank(parsed.data.bio),
    })
    .where(eq(usersTable.id, req.user.id))
    .returning();
  const owner = await ownerTutor();
  res.json(publicTutorProfile(me, owner?.id));
});

// GET /my-tutors, for a student or parent: each child's (or their own) tutor,
// and whether a parent still needs to approve them before lessons.
router.get("/my-tutors", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (req.user.role !== "student" && req.user.role !== "parent") { res.json([]); return; }

  const studentIds = req.user.role === "parent" ? await linkedStudentIds(req.user.id) : [req.user.id];
  if (studentIds.length === 0) { res.json([]); return; }

  const students = await db.select().from(usersTable).where(inArray(usersTable.id, studentIds));
  const owner = await ownerTutor();
  const tutorIds = [...new Set(students.map((s) => s.tutorId ?? owner?.id).filter((v): v is string => Boolean(v)))];
  const tutors = tutorIds.length
    ? await db.select().from(usersTable).where(inArray(usersTable.id, tutorIds))
    : [];
  const tutorMap = new Map(tutors.map((t) => [t.id, t]));

  res.json(
    students.flatMap((s) => {
      const tutor = tutorMap.get(s.tutorId ?? owner?.id ?? "");
      if (!tutor) return [];
      return [{
        studentId: s.id,
        studentName: [s.firstName, s.lastName].filter(Boolean).join(" ") || s.username || "Student",
        tutor: publicTutorProfile(tutor, owner?.id),
        needsApproval: needsTutorApproval(s, owner?.id),
      }];
    }),
  );
});

// POST /users/:studentId/approve-tutor, a linked parent approves their
// child's current tutor.
router.post("/users/:studentId/approve-tutor", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (req.user.role !== "parent") { res.status(403).json({ error: "Only a parent can approve a tutor" }); return; }
  const studentId = String(req.params.studentId);
  if (!(await linkedStudentIds(req.user.id)).includes(studentId)) {
    res.status(403).json({ error: "You can only approve tutors for your linked children" });
    return;
  }
  await db
    .update(usersTable)
    .set({ tutorApprovedAt: new Date(), tutorApprovedBy: req.user.id })
    .where(eq(usersTable.id, studentId));
  res.json({ success: true });
});

export default router;
