/**
 * Fills an empty database with the team, clients and naming options.
 *   npm run db:seed            -> team, clients, naming options
 *   npm run db:seed -- --demo  -> also adds a few sample creatives to click around
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config();

async function main() {
  const { db } = await import("../src/db");
  const s = await import("../src/db/schema");

  const existing = await db.select().from(s.members);
  if (existing.length > 0) {
    console.log("Database already has data, skipping seed.");
    return;
  }

  const team = await db
    .insert(s.members)
    .values([
      { name: "Abdul Qadir", role: "creative_director", isAdmin: true, color: "#2563eb" },
      { name: "Sarah", role: "reviewer", color: "#d97706" },
      { name: "Azan", role: "media_buyer", isAdmin: true, color: "#059669" },
    ])
    .returning();

  // Made-up clients. Never put a real client's details here: this file is public.
  const johnBrief = `Roofing ad built from before/after photos.

The finished video should have:
- Royalty-free music/audio
- Before and after text on screen
- End card visible for 2 seconds with the logo and big text "Bright Home Roofing Austin"
- CTA: Get a free estimate today!`;

  const clientRows = await db
    .insert(s.clients)
    .values([
      {
        name: "John",
        code: "JOHN",
        businessName: "Bright Home Roofing",
        location: "Austin, TX",
        services: ["Roof replacement", "Roof repair"],
        weeklyQuota: 10,
        endCardText: "Bright Home Roofing Austin",
        cta: "Get a free estimate today!",
        defaultBrief: johnBrief,
        notes: "Sample client. Test with and without an end card.",
      },
      {
        name: "Emma",
        code: "EMMA",
        businessName: "Fresh Nest Cleaning",
        location: "Miami, FL",
        services: ["Home cleaning", "Window cleaning", "Carpet cleaning"],
        weeklyQuota: 10,
        defaultBrief: "Ad built from job-site and before/after footage.",
        notes: "Sample client.",
      },
      {
        name: "David",
        code: "DAVID",
        businessName: "Peak Web Studio",
        location: "Nationwide (B2B)",
        services: ["Web design", "Marketing"],
        weeklyQuota: 3,
        defaultBrief: "Direct-to-camera ad.",
        notes: "Sample client.",
      },
    ])
    .returning();

  const opts: { kind: "format" | "angle" | "hook"; value: string }[] = [
    ...["9:16", "4:5", "1:1", "16:9"].map((value) => ({ kind: "format" as const, value })),
    ...[
      "Before After",
      "Transformation",
      "Direct To Camera",
      "Testimonial",
      "Process",
      "Problem Solution",
      "Drone Showcase",
      "Offer",
    ].map((value) => ({ kind: "angle" as const, value })),
    ...[
      "Color Reveal",
      "Question",
      "Bold Claim",
      "Satisfying Clean",
      "Fast Cuts",
      "Local Callout",
      "Price Callout",
      "Pattern Interrupt",
    ].map((value) => ({ kind: "hook" as const, value })),
  ];
  await db.insert(s.namingOptions).values(opts.map((o, i) => ({ ...o, sortOrder: i })));

  console.log(`Seeded ${team.length} team members, ${clientRows.length} clients, ${opts.length} naming options.`);

  if (process.argv.includes("--demo")) {
    const [abdul, sarah, azan] = team;
    const [john, emma] = clientRows;
    const demo = [
      { client: john, title: "Full roof replacement", angle: "Before After", hook: "Color Reveal", status: "review" as const, service: "Roof replacement" },
      { client: john, title: "Storm damage repair", angle: "Transformation", hook: "Fast Cuts", status: "editing" as const, service: "Roof repair" },
      { client: john, title: "New shingles in one day", angle: "Before After", hook: "Question", status: "brief" as const, service: "Roof replacement" },
      { client: john, title: "Old roof, new roof", angle: "Before After", hook: "Bold Claim", status: "approved" as const, service: "Roof replacement" },
      { client: emma, title: "Window cleaning reveal", angle: "Transformation", hook: "Satisfying Clean", status: "revisions" as const, service: "Window cleaning" },
      { client: emma, title: "Carpet cleaning explainer", angle: "Problem Solution", hook: "Question", status: "editing" as const, service: "Carpet cleaning" },
      { client: emma, title: "Kitchen deep clean", angle: "Before After", hook: "Satisfying Clean", status: "live" as const, service: "Home cleaning" },
    ];
    const { eq } = await import("drizzle-orm");
    const counters = new Map<number, number>();
    for (const d of demo) {
      const n = counters.get(d.client.id) ?? 1;
      counters.set(d.client.id, n + 1);
      const now = new Date();
      const [c] = await db
        .insert(s.creatives)
        .values({
          clientId: d.client.id,
          number: n,
          title: d.title,
          service: d.service,
          format: "9:16",
          angle: d.angle,
          hook: d.hook,
          status: d.status,
          assigneeId: abdul.id,
          brief: d.client.defaultBrief,
          createdById: sarah.id,
          submittedAt: ["review", "revisions", "approved", "live"].includes(d.status) ? now : null,
          approvedAt: ["approved", "live"].includes(d.status) ? now : null,
          launchedAt: d.status === "live" ? now : null,
        })
        .returning();
      await db.insert(s.activity).values({ creativeId: c.id, actorId: sarah.id, message: "created this creative" });
      if (d.status !== "brief" && d.status !== "editing") {
        await db.insert(s.versions).values({
          creativeId: c.id,
          number: 1,
          driveUrl: "https://drive.google.com/file/d/DEMO_FILE_ID_123/view",
          driveFileId: "DEMO_FILE_ID_123",
          status: d.status === "revisions" ? "changes_requested" : d.status === "review" ? "in_review" : "approved",
          uploadedById: abdul.id,
        });
      }
    }
    for (const [clientId, next] of counters) {
      await db.update(s.clients).set({ nextNumber: next }).where(eq(s.clients.id, clientId));
    }
    void azan;
    console.log(`Added ${demo.length} demo creatives.`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
