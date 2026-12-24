/**
 * Folders inside a campaign, copied from the subfolders of its Drive folder.
 * Each ad holds its path, "Fire" or "Fire › November"; "" is not in a folder.
 */
const SEP = " › ";

export const folderPath = (...names: string[]) => names.filter(Boolean).join(SEP);
export const folderParts = (path: string) => (path ? path.split(SEP) : []);
/** A Drive folder's name, safe to use in a path. */
export const folderName = (name: string) => name.replaceAll("›", ">").trim() || "Untitled";

/** What's directly in a folder ("" for the campaign itself): its folders in name order, and what sits loose in it. */
export function openFolder<T extends { folder: string }>(items: T[], at = "") {
  const depth = folderParts(at).length;
  const inside = items.filter((x) => !at || x.folder === at || x.folder.startsWith(at + SEP));
  const groups = Map.groupBy(inside, (x) => folderPath(...folderParts(x.folder).slice(0, depth + 1)));
  const loose = groups.get(at) ?? [];
  groups.delete(at);
  const folders = [...groups]
    .map(([path, items]) => ({ path, name: folderParts(path).at(-1)!, items }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { inside, folders, loose };
}

/**
 * Where a video goes in a campaign. A campaign that already has folders, given the link of some other
 * folder ("Water"), gets that folder added to it instead of its videos ending up loose.
 */
export function folderIn(videoFolder: string, source: { folderId: string; name: string }, campaign: { isMain: boolean; hasFolders: boolean }) {
  return source.folderId && campaign.hasFolders && !campaign.isMain ? folderPath(folderName(source.name), videoFolder) : videoFolder;
}

/** Should an ad already in the campaign move to where its video now is? Only the campaign's own Drive folder can take it out of a folder. */
export const shouldRefile = (now: string, next: string, isMain: boolean) => now !== next && (next !== "" || isMain);
