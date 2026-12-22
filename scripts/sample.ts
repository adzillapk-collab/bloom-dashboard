/**
 * Fills the sample database with made-up clients, campaigns, ads and variations, to try the tool at full size.
 *   npm run db:sample   -> creates .pglite-sample (safe to delete and run again)
 *   npm run dev:sample  -> opens the tool on it
 */
async function main() {
  if (process.env.DATABASE_URL || !process.env.PGLITE_DIR?.endsWith(".pglite-sample")) throw new Error("Only for the sample database. Use: npm run db:sample");
  const { db } = await import("../src/db");
  const s = await import("../src/db/schema");
  const { and, eq } = await import("drizzle-orm");
  if ((await db.select().from(s.clients)).length > 3) return console.log("The sample clients are already there.");
  const team = await db.select().from(s.members);
  const partner = team.find((m) => m.role === "reviewer")!;
  const admin = team.find((m) => m.role === "admin")!;
  const files = ["1VhMRTOLeqOBa7q8s1o3Vi1nt3rES_TDM", "1OI5ALgQZZtN_SNW6F5rNlvzlef2mai3f", "1vnZhOyv7JJNHcN5GUisFT4l1MP-NRF7E", "13WcBv8d4YK_DpURjLgC1f5bPWHf23Ies"];
  const names = ["Alder Roofing", "Bayside Dental", "Bright Lawn Care", "Cedar & Co Kitchens", "Coastline Pools", "Crown Windows", "Desert Air HVAC", "Evergreen Tree Service", "Falcon Garage Doors", "Granite Works", "Harbor Med Spa", "Ironwood Fencing", "Juniper Flooring", "Lakeview Plumbing", "Maple Movers", "Northstar Solar", "Oakridge Landscaping", "Pinnacle Concrete", "Riverbend Remodeling Group", "Summit Electric", "Willow Skin Clinic"];
  const stages = ["live", "review", "approved", "editing", "live", "revisions", "brief", "live"] as const;
  const titles = ["Finished job reveal", "Three mistakes to avoid", "Owner talks to camera", "Before and after in ten seconds", "Customer reaction", "Price breakdown"];
  const notes = ["New hook: start on the finished job", "15-second cut", "Summer offer end card", "Text on screen, no voiceover"];
  let k = 0;
  let ads = 0;
  for (const [i, name] of names.entries()) {
    const code = name.replace(/[^A-Za-z]/g, "").slice(0, 5).toUpperCase() + i;
    const [c] = await db.insert(s.clients).values({ name, code, businessName: `${name} LLC`, partnerId: i % 7 === 3 ? partner.id : null, weeklyQuota: 5 }).returning();
    let number = 1;
    // A couple of clients are brand new, with nothing yet.
    for (let p = 0; p < (i % 9 === 8 ? 0 : 1 + (i % 4)); p++) {
      const at = new Date(Date.now() - (i * 3 + p) * 5e6);
      const [campaign] = await db.insert(s.projects).values({ clientId: c.id, name: ["Spring push", "Batch 2", "Retargeting", "Holiday offer"][p], createdAt: at }).returning();
      for (let a = 0; a < 2 + ((i + p) % 5); a++, number++) {
        let original: number | null = null;
        const variations = a % 3 === 0 ? 1 + ((i + a) % 4) : 0;
        for (let v = 0; v <= variations; v++) {
          const status = i % 3 === 0 ? "live" : stages[k++ % stages.length];
          const letter = v ? "ABCDE"[v] : "";
          const approved = status === "live" || status === "approved";
          const [ad]: { id: number }[] = await db
            .insert(s.creatives)
            .values({
              clientId: c.id, projectId: campaign.id, number, variantLetter: letter, parentId: original, variantNote: v ? notes[v - 1] : "",
              title: titles[a % 6] + (v ? ` ${letter}` : ""), status, assigneeId: admin.id, format: "9:16",
              updatedAt: at, submittedAt: at, approvedAt: approved ? at : null, launchedAt: status === "live" ? at : null,
            })
            .returning({ id: s.creatives.id });
          original ??= ad.id;
          ads++;
          if (status === "brief") continue;
          const file = files[(k + i + a) % files.length];
          await db.insert(s.versions).values({
            creativeId: ad.id, number: 1, driveUrl: `https://drive.google.com/file/d/${file}/view`, driveFileId: file, uploadedById: admin.id,
            status: approved ? "approved" : status === "revisions" ? "changes_requested" : status === "review" ? "in_review" : "draft",
          });
        }
      }
    }
    await db.update(s.clients).set({ nextNumber: number }).where(eq(s.clients.id, c.id));
  }
  // One direct client with a login, and an ad waiting for them.
  const [bayside] = await db.select().from(s.clients).where(eq(s.clients.name, "Bayside Dental"));
  await db.insert(s.members).values({ name: bayside.name, role: "client", clientId: bayside.id, email: "client@example.com", color: "#0f766e" });
  const [sent] = await db.select().from(s.creatives).where(and(eq(s.creatives.clientId, bayside.id), eq(s.creatives.status, "review")));
  if (sent) {
    await db.update(s.creatives).set({ status: "client_review" }).where(eq(s.creatives.id, sent.id));
    await db.update(s.versions).set({ sentToClientAt: new Date() }).where(eq(s.versions.creativeId, sent.id));
  }
  console.log(`Added ${names.length} sample clients and ${ads} ads.`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
