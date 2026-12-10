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
