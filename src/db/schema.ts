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
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

/** "reviewer" is a white-label partner. "client" is a direct client: they only get the pages under /client. */
/** The job someone does. What they control on top of that is members.isAdmin. */
export const roleEnum = pgEnum("role", ["creative_director", "editor", "reviewer", "media_buyer", "client"]);

export const statusEnum = pgEnum("creative_status", [
  "brief",
  "editing",
  "review",
  "revisions",
  "approved",
  "live",
  // Approved by us, waiting for the client's own approval. Only for direct clients who can sign in.
  "client_review",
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
  /** Admin access, whatever their job. Only means something for our own team (see can.manage). */
  isAdmin: boolean("is_admin").notNull().default(false),
  color: text("color").notNull().default("#6366f1"),
  active: boolean("active").notNull().default(true),
  /** Role "client" only: whose sign-in this is. One per client; several people can share it by email. */
  clientId: integer("client_id").references((): AnyPgColumn => clients.id, { onDelete: "cascade" }),
  /** The Google accounts that open this profile: lower case, comma separated ("a@x.com,b@y.com"). Null = can't sign in yet. */
  email: text("email").unique("members_email_unique"),
  /** Raised to end every session this person has (when an email is removed). */
  sessionVersion: integer("session_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** People who signed up and aren't members (yet). Approving one adds them as a member and removes this row. */
export const signupRequests = pgTable("signup_requests", {
  id: serial("id").primaryKey(),
  /** Confirmed by Google, lower case. */
  email: text("email").notNull().unique("signup_requests_email_unique"),
  name: text("name").notNull(),
  /** Kept after a no, so signing up again doesn't ask again. */
  rejectedAt: timestamp("rejected_at", { withTimezone: true }),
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
    /** Folder inside the campaign, from the Drive subfolder it came from: "Fire" or "Fire › November". "" for none. */
    folder: text("folder").notNull().default(""),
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
    // Counts per client and per campaign are read from these alone, without opening the ads.
    index("creatives_client_status_idx").on(t.clientId, t.status),
    index("creatives_project_status_idx").on(t.projectId, t.status, t.updatedAt),
    index("creatives_status_idx").on(t.status),
    index("creatives_parent_idx").on(t.parentId),
    index("creatives_updated_idx").on(t.updatedAt),
    index("creatives_approved_idx").on(t.approvedAt),
    index("creatives_launched_idx").on(t.launchedAt),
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
    /** When we approved it for the client to see. They never see versions without it (or our final approval). */
    sentToClientAt: timestamp("sent_to_client_at", { withTimezone: true }),
    qc: jsonb("qc").$type<Record<string, boolean>>().notNull().default({}),
    uploadedById: integer("uploaded_by_id").references(() => members.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("versions_latest_idx").on(t.creativeId, t.number), index("versions_file_idx").on(t.driveFileId)],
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
    /** Seconds into the video. Only older notes have it. */
    timestampSec: real("timestamp_sec"),
    resolved: boolean("resolved").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("comments_creative_idx").on(t.creativeId), index("comments_version_idx").on(t.versionId), index("comments_created_idx").on(t.createdAt)],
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
  (t) => [index("activity_creative_idx").on(t.creativeId), index("activity_created_idx").on(t.createdAt)],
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
export type SignupRequest = typeof signupRequests.$inferSelect;
export type Version = typeof versions.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type Role = (typeof roleEnum.enumValues)[number];
export type Status = (typeof statusEnum.enumValues)[number];
export type NamingKind = (typeof namingKindEnum.enumValues)[number];
