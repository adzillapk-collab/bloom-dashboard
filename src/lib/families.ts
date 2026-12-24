import "server-only";
import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { creatives } from "@/db/schema";

/** Before originals are deleted: their oldest remaining variation takes over, so the family stays together. */
export async function handOverFamilies(ids: number[]) {
  const orphans = await db
    .select({ id: creatives.id, parentId: creatives.parentId })
    .from(creatives)
    .where(and(inArray(creatives.parentId, ids), notInArray(creatives.id, ids)))
    .orderBy(asc(creatives.id));
  for (const root of new Set(orphans.map((o) => o.parentId!))) {
    const [next, ...rest] = orphans.filter((o) => o.parentId === root).map((o) => o.id);
    await db.update(creatives).set({ parentId: null }).where(eq(creatives.id, next));
    if (rest.length) await db.update(creatives).set({ parentId: next }).where(inArray(creatives.id, rest));
  }
}
