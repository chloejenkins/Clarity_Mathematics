import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp, varchar } from "drizzle-orm/pg-core";

// (IMPORTANT) This table is mandatory for Replit Auth, don't drop it.
export const sessionsTable = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

// (IMPORTANT) This table is mandatory for Replit Auth, don't drop it.
export const usersTable = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: varchar("username").unique(),
  email: varchar("email").unique(),
  firstName: varchar("first_name"),
  lastName: varchar("last_name"),
  profileImageUrl: varchar("profile_image_url"),
  role: varchar("role").notNull().default("student"),
  tutorId: varchar("tutor_id"),
  hourlyRate: integer("hourly_rate").notNull().default(40), // tutor's rate in whole dollars
  // A tutor's public profile, shown to families choosing or approving a tutor.
  // Never holds contact details or where the tutor lives.
  tutorGrade: varchar("tutor_grade"),
  tutorSubjects: varchar("tutor_subjects"),
  tutorBio: text("tutor_bio"),
  // How a tutor's families pay them (each tutor is paid directly). Shown only
  // to that tutor's own families, on the Payments page.
  payVenmo: varchar("pay_venmo"),
  payZelle: varchar("pay_zelle"),
  payGreenlight: varchar("pay_greenlight"),
  // On a student's row: when a parent approved the student's current tutor
  // (cleared whenever the tutor changes). Lessons with the owner need none.
  tutorApprovedAt: timestamp("tutor_approved_at", { withTimezone: true }),
  tutorApprovedBy: varchar("tutor_approved_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type UpsertUser = typeof usersTable.$inferInsert;
export type User = typeof usersTable.$inferSelect;
