import { db, usersTable } from "@workspace/db";
import { asc, eq } from "drizzle-orm";

type UserRow = typeof usersTable.$inferSelect;

/**
 * The business owner: the tutor account that was created first (Chloé).
 *
 * Several places need "the" tutor when nothing more specific is known: the
 * one lesson price every family pays, a new student or parent who didn't pick
 * a tutor, and files from a student with no tutor yet. With one tutor any
 * order works, but once more tutors join, an unordered `limit(1)` could pick
 * any of them. Ordering by sign-up date keeps it on the owner.
 */
export async function ownerTutor(): Promise<UserRow | undefined> {
  const [owner] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.role, "tutor"))
    .orderBy(asc(usersTable.createdAt), asc(usersTable.id))
    .limit(1);
  return owner;
}

/** Whether this user is the owner. */
export async function isOwner(userId: string): Promise<boolean> {
  return (await ownerTutor())?.id === userId;
}

/**
 * Whether a student still needs a parent's OK before lessons with their tutor.
 * Lessons with the owner never need it. Any other tutor needs a parent to
 * approve them first, because tutors and students are both minors.
 */
export function needsTutorApproval(
  student: Pick<UserRow, "tutorId" | "tutorApprovedAt">,
  ownerId: string | undefined,
): boolean {
  if (!student.tutorId || student.tutorId === ownerId) return false;
  return !student.tutorApprovedAt;
}

/** "Sam R." for a tutor shown to families: first name and last initial only. */
export function tutorDisplayName(u: Pick<UserRow, "firstName" | "lastName" | "username"> | undefined): string {
  if (!u) return "Tutor";
  const first = u.firstName?.trim();
  const initial = u.lastName?.trim()?.[0];
  if (first) return initial ? `${first} ${initial}.` : first;
  return u.username || "Tutor";
}

/** What families may see about a tutor: no email, phone or location. */
export function publicTutorProfile(u: UserRow, ownerId: string | undefined) {
  return {
    id: u.id,
    name: tutorDisplayName(u),
    profileImageUrl: u.profileImageUrl ?? null,
    grade: u.tutorGrade ?? null,
    subjects: u.tutorSubjects ?? null,
    bio: u.tutorBio ?? null,
    isOwner: u.id === ownerId,
  };
}

/** A tutor has filled in a profile and at least one way to be paid, so families can pick them. */
export function isReadyForFamilies(
  u: Pick<UserRow, "tutorGrade" | "tutorSubjects" | "tutorBio" | "payVenmo" | "payZelle" | "payGreenlight">,
): boolean {
  const hasProfile = Boolean(u.tutorGrade || u.tutorSubjects || u.tutorBio);
  const canBePaid = Boolean(u.payVenmo || u.payZelle || u.payGreenlight);
  return hasProfile && canBePaid;
}
