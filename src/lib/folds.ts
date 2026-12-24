/**
 * Which campaigns someone left folded open, kept in a cookie so the page arrives already right.
 * "67.1_64.0": campaign 67 open, 64 closed, last touched first. Ones not in it use the default.
 */
export const FOLDS_COOKIE = "folds";
const KEEP = 80;
/** "grid" for campaigns as cards; anything else is the list. */
export const VIEW_COOKIE = "campaigns";

export function readFolds(value = ""): Map<number, boolean> {
  return new Map(value.split("_").flatMap((x) => (/^\d+\.[01]$/.test(x) ? [[Number(x.split(".")[0]), x.endsWith("1")] as const] : [])));
}

export const writeFolds = (folds: Map<number, boolean>) => [...folds].slice(0, KEEP).map(([id, open]) => `${id}.${Number(open)}`).join("_");
