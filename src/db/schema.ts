import {
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
  index,
  date,
} from "drizzle-orm/pg-core";

/** "reviewer" is a white-label partner. Clients themselves don't sign in. */
export const roleEnum = pgEnum("role", ["admin", "editor", "reviewer", "media_buyer"]);

export const statusEnum = pgEnum("creative_status", [
  "brief",
  "editing",
  "review",
  "revisions",
  "approved",
  "live",
]);

export const versionStatusEnum = pgEnum("version_status", [
  "draft",
  "in_review",
  "approved",
  "changes_requested",
]);

export const namingKindEnum = pgEnum("naming_kind", ["format", "angle", "hook"]);

export const members = pgTable("members", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  role: roleEnum("role").notNull().default("editor"),
  color: text("color").notNull().default("#6366f1"),
  active: boolean("active").notNull().default(true),
  /** The Google accounts that open this profile: lower case, comma separated ("a@x.com,b@y.com"). Null = can't sign in yet. */
  email: text("email").unique("members_email_unique"),
  /** Raised to end every session this person has (when an email is removed). */
  sessionVersion: integer("session_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const clients = pgTable(
  "clients",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    /** Short uppercase code used in Creative IDs, e.g. JOHN -> JOHN-0042 */
    code: text("code").notNull(),
    businessName: text("business_name").notNull().default(""),
    /** White-label: the partner (a member with the Partner role) we make this client's ads for. Null = our own direct client. */
    partnerId: integer("partner_id").references(() => members.id, { onDelete: "set null" }),
    location: text("location").notNull().default(""),
    services: jsonb("services").$type<string[]>().notNull().default([]),
    weeklyQuota: integer("weekly_quota").notNull().default(10),
    // Brand kit
    logoUrl: text("logo_url").notNull().default(""),
    brandColors: text("brand_colors").notNull().default(""),
    endCardText: text("end_card_text").notNull().default(""),
    cta: text("cta").notNull().default(""),
    // Drive folders
    assetsFolderUrl: text("assets_folder_url").notNull().default(""),
    deliveryFolderUrl: text("delivery_folder_url").notNull().default(""),
    // Defaults copied into each new creative
    defaultBrief: text("default_brief").notNull().default(""),
    qcChecklist: jsonb("qc_checklist").$type<string[]>().notNull().default([]),
    notes: text("notes").notNull().default(""),
    archived: boolean("archived").notNull().default(false),
    nextNumber: integer("next_number").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("clients_code_idx").on(t.code)],
);

export const namingOptions = pgTable("naming_options", {
  id: serial("id").primaryKey(),
  kind: namingKindEnum("kind").notNull(),
  value: text("value").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

/**
 * A request from the client (shown as "Requests"): what they need and a link to their footage folder.
 * The team imports finished ads from our own Drive folder into it; each video becomes a creative.
 */
export const projects = pgTable(
  "projects",
  {
    id: serial("id").primaryKey(),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The client's footage folder, attached when they make the request. */
    footageFolderUrl: text("footage_folder_url").notNull().default(""),
    /** What the client asked for. */
    brief: text("brief").notNull().default(""),
    dueDate: date("due_date"),
    createdById: integer("created_by_id").references(() => members.id, { onDelete: "set null" }),
    /** Our Drive folder of finished ads, remembered from the last import so "Import new videos" can re-read it. */
    driveFolderUrl: text("drive_folder_url").notNull().default(""),
    driveFolderId: text("drive_folder_id").notNull().default(""),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("projects_client_idx").on(t.clientId), index("projects_folder_idx").on(t.driveFolderId)],
);

export const creatives = pgTable(
  "creatives",
  {
    id: serial("id").primaryKey(),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
    /** Per-client running number. Variations share their original's number. */
    number: integer("number").notNull(),
    /** "" for an original ad, "B", "C"... for its variations */
    variantLetter: text("variant_letter").notNull().default(""),
    /** The original this is a variation of. Always the original, never another variation. */
    parentId: integer("parent_id"),
    /** What's different from the original. */
    variantNote: text("variant_note").notNull().default(""),
    title: text("title").notNull(),
    service: text("service").notNull().default(""),
    format: text("format").notNull().default(""),
    angle: text("angle").notNull().default(""),
    hook: text("hook").notNull().default(""),
    status: statusEnum("status").notNull().default("brief"),
    assigneeId: integer("assignee_id").references(() => members.id, { onDelete: "set null" }),
    brief: text("brief").notNull().default(""),
    sourceFootage: text("source_footage").notNull().default(""),
    dueDate: date("due_date"),
    adSetNote: text("ad_set_note").notNull().default(""),
    /** One of the best running ads: worth making variations of. */
    winner: boolean("winner").notNull().default(false),
    /** Why it works, in the team's words ("$11 leads, 3x the others"). Goes into the variations prompt. */
    winnerNote: text("winner_note").notNull().default(""),
    // What's in the video, for search. Filled from the folder's creatives.json on import (or by hand).
    summary: text("summary").notNull().default(""),
    script: text("script").notNull().default(""),
    onScreenText: text("on_screen_text").notNull().default(""),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    createdById: integer("created_by_id").references(() => members.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    launchedAt: timestamp("launched_at", { withTimezone: true }),
  },
  (t) => [
    index("creatives_client_idx").on(t.clientId),
    index("creatives_status_idx").on(t.status),
    index("creatives_project_idx").on(t.projectId),
    uniqueIndex("creatives_code_idx").on(t.clientId, t.number, t.variantLetter),
  ],
);

export const versions = pgTable(
  "versions",
  {
    id: serial("id").primaryKey(),
    creativeId: integer("creative_id")
      .notNull()
      .references(() => creatives.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    driveUrl: text("drive_url").notNull(),
    driveFileId: text("drive_file_id").notNull().default(""),
    notes: text("notes").notNull().default(""),
    status: versionStatusEnum("status").notNull().default("draft"),
    qc: jsonb("qc").$type<Record<string, boolean>>().notNull().default({}),
    uploadedById: integer("uploaded_by_id").references(() => members.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("versions_creative_idx").on(t.creativeId)],
);

export const comments = pgTable(
  "comments",
  {
    id: serial("id").primaryKey(),
    creativeId: integer("creative_id")
      .notNull()
      .references(() => creatives.id, { onDelete: "cascade" }),
    versionId: integer("version_id").references(() => versions.id, { onDelete: "cascade" }),
    authorId: integer("author_id").references(() => members.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    /** Seconds into the video, null for general comments */
    timestampSec: real("timestamp_sec"),
    resolved: boolean("resolved").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("comments_creative_idx").on(t.creativeId)],
);

export const activity = pgTable(
  "activity",
  {
    id: serial("id").primaryKey(),
    creativeId: integer("creative_id")
      .notNull()
      .references(() => creatives.id, { onDelete: "cascade" }),
    actorId: integer("actor_id").references(() => members.id, { onDelete: "set null" }),
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activity_creative_idx").on(t.creativeId)],
);

/** The full row, email included. Server only: never pass it to a component a partner can open. */
export type MemberRecord = typeof members.$inferSelect;
/** What the app passes around. No email address, so ours don't end up in a partner's browser. */
export type Member = Omit<MemberRecord, "email" | "sessionVersion">;
export function toMember({ email: _e, sessionVersion: _v, ...m }: MemberRecord): Member {
  return m;
}
/** For the screens where the team manages people. */
export type Person = Member & { email: string };
export const toPerson = (m: MemberRecord): Person => ({ ...toMember(m), email: m.email ?? "" });
export type Client = typeof clients.$inferSelect;
export type Creative = typeof creatives.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Version = typeof versions.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type Role = (typeof roleEnum.enumValues)[number];
export type Status = (typeof statusEnum.enumValues)[number];
export type NamingKind = (typeof namingKindEnum.enumValues)[number];
