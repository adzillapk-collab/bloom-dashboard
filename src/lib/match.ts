/**
 * Matching a re-exported video to the ad it replaces.
 *
 * The usual flow: the partner asks for changes, the editor exports V2 into the same Drive folder
 * (often deleting V1, often naming it "AD - 1 v2.mp4" or keeping "AD - 1.mp4"). On the next import,
 * each new file gets a suggested ad to attach to as its next version.
 */

/** "Copy of AD - 1 (v2) FINAL.mp4" -> "ad 1" */
export function baseName(name: string) {
  return name
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,4}$/, "")
    // "Roof_BeforeShot_V2": an underscore isn't a word break in a regex, so the "V2" would be missed.
    .replace(/_+/g, " ")
    .replace(/\bcopy of\b/g, " ")
    .replace(/\b(v|ver|version|rev|revision|edit|take)\s*[-_.]?\s*\d+\b/g, " ")
    .replace(/\b(final|new|updated|fixed|revised)\b/g, " ")
    .replace(/\(\s*\d+\s*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export type MatchAd = {
  id: number;
  code: string;
  title: string;
  status: string;
  projectId: number | null;
  /** Folder inside the campaign. */
  folder: string;
  /** Set on variations: the original. */
  parentId: number | null;
  versionCount: number;
  /** Its latest video is no longer in the folder (the editor deleted it after exporting a new one). */
  fileMissing: boolean;
};

/** Best guess for which ad a new file updates, or null for "it's a new ad". */
export function suggestTarget(fileName: string, ads: MatchAd[]): number | null {
  const name = baseName(fileName);
  if (!name) return null;

  // Same name once version tags are ignored: "AD - 1 v2" updates "AD - 1".
  const same = ads.filter((a) => baseName(a.title) === name);
  if (same.length === 1) return same[0].id;
  if (same.length > 1) {
    const waiting = same.filter((a) => a.status === "revisions");
    if (waiting.length === 1) return waiting[0].id;
  }

  // The old file is gone and the names overlap ("AD - 1" vs "AD - 1 shorter cut").
  const gone = ads.filter((a) => a.fileMissing && a.status === "revisions");
  const overlap = gone.filter((a) => {
    const t = baseName(a.title);
    // Whole words only, so "ad 12" doesn't count as overlapping "ad 1".
    return t.length > 2 && (name.startsWith(t + " ") || t.startsWith(name + " "));
  });
  if (overlap.length === 1) return overlap[0].id;
  return null;
}
