import { Router, type IRouter, type Request, type Response } from "express";
import { getAuth, clerkClient } from "@clerk/express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { strictRateLimiter } from "../middlewares/rateLimit";
import { ownerTutor } from "../lib/owner";

const router: IRouter = Router();

router.get("/auth/user", async (req: Request, res: Response) => {
  const { userId } = getAuth(req);

  if (!userId) {
    res.json({ authenticated: false, user: undefined });
    return;
  }

  try {
    let [dbUser] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    const clerkUser = await clerkClient.users.getUser(userId);

    if (!dbUser) {
      const role = "pending";

      const userData = {
        id: userId,
        username: clerkUser.username,
        email: clerkUser.emailAddresses[0]?.emailAddress ?? null,
        firstName: clerkUser.firstName,
        lastName: clerkUser.lastName,
        profileImageUrl: clerkUser.imageUrl ?? null,
        role,
      };

      [dbUser] = await db
        .insert(usersTable)
        .values(userData)
        .onConflictDoUpdate({
          target: usersTable.id,
          set: { ...userData, updatedAt: new Date() },
        })
        .returning();

    }

    // The web pages read the role from Clerk, but this database is the source
    // of truth. They drift apart when one Clerk account is used with more
    // than one database (e.g. old Replit test accounts signing in to a fresh
    // site, where Clerk still says "tutor" but there is no row here), so
    // bring Clerk back in line. The page reloads the Clerk user when it sees
    // a different role here.
    const wanted: Record<string, string | null> = { role: dbUser.role };
    if (dbUser.role !== "tutor" && dbUser.tutorId) wanted.tutorId = dbUser.tutorId;
    const current = (clerkUser.publicMetadata ?? {}) as Record<string, unknown>;
    if (current.role !== wanted.role || (current.tutorId ?? null) !== (wanted.tutorId ?? null)) {
      await clerkClient.users.updateUserMetadata(userId, {
        publicMetadata: { ...wanted, tutorId: wanted.tutorId ?? null },
      });
    }

    res.json({
      authenticated: true,
      user: {
        id: dbUser.id,
        username: dbUser.username,
        firstName: dbUser.firstName,
        lastName: dbUser.lastName,
        profileImageUrl: dbUser.profileImageUrl,
        role: dbUser.role,
        isOwner: dbUser.role === "tutor" && (await ownerTutor())?.id === dbUser.id,
      },
    });
  } catch (err) {
    req.log?.error({ err }, "Failed to get/create user");
    res.status(500).json({ error: "Internal server error" });
  }
});

// Pull the caller's current Clerk profile (name, username, avatar) into our
// users row, so profile-picture / name changes propagate to other users.
router.post("/auth/sync-profile", strictRateLimiter, async (req: Request, res: Response) => {
  const { userId } = getAuth(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }
  try {
    const clerkUser = await clerkClient.users.getUser(userId);
    await db
      .update(usersTable)
      .set({
        username: clerkUser.username,
        email: clerkUser.emailAddresses[0]?.emailAddress ?? null,
        firstName: clerkUser.firstName,
        lastName: clerkUser.lastName,
        profileImageUrl: clerkUser.imageUrl ?? null,
        updatedAt: new Date(),
      })
      .where(eq(usersTable.id, userId));
    res.json({ success: true, profileImageUrl: clerkUser.imageUrl ?? null });
  } catch (err) {
    req.log?.error({ err }, "Failed to sync profile");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
