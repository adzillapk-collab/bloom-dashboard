"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { ChevronRight, LayoutGrid, List, Search } from "lucide-react";
import { FOLDS_COOKIE, VIEW_COOKIE, readFolds, writeFolds } from "@/lib/folds";
import { SelectButton } from "./select-ads";
import { cx } from "./ui";

type Ctx = { open: Map<number, boolean>; set: (ids: number[], open: boolean) => void; found: (id: number) => boolean; grid: boolean };
const FoldsCtx = createContext<Ctx>({ open: new Map(), set: () => {}, found: () => true, grid: false });

/** What was changed since the page loaded: going back can show an older copy of the page. */
const changed = new Map<number, boolean>();
let changedView: boolean | null = null;
/** With more than this many, a box to find one by name. */
const MANY = 8;

/** A list of campaigns that fold open and shut. `open` is how each one starts, `words` what the find box looks through. Id 0 is for videos outside campaigns. */
export function Folds({ items, grid: startGrid, children }: { /** Shown as cards instead of rows. */ grid: boolean; items: { id: number; open: boolean; words: string }[]; children: ReactNode }) {
  const [, again] = useState(0);
  const [query, setQuery] = useState("");
  const open = new Map(items.map((x) => [x.id, changed.get(x.id) ?? x.open]));
  const set = (ids: number[], to: boolean) => {
    for (const id of ids) changed.set(id, to);
    const now = new Map(ids.map((id) => [id, to]));
    const saved = document.cookie.match(new RegExp(`(?:^|; )${FOLDS_COOKIE}=([^;]*)`))?.[1];
    for (const [id, was] of readFolds(saved)) if (!now.has(id)) now.set(id, was);
    document.cookie = `${FOLDS_COOKIE}=${writeFolds(now)}; path=/; max-age=31536000; samesite=lax`;
    again((n) => n + 1);
  };
  const q = query.trim().toLowerCase();
  const hits = new Set(items.filter((x) => x.words.toLowerCase().includes(q)).map((x) => x.id));
  const count = items.filter((x) => x.id > 0).length;
  const grid = changedView ?? startGrid;
  const setGrid = (to: boolean) => {
    changedView = to;
    document.cookie = `${VIEW_COOKIE}=${to ? "grid" : "list"}; path=/; max-age=31536000; samesite=lax`;
    again((n) => n + 1);
  };
  const anyOpen = [...open.values()].some(Boolean);
  return (
    <FoldsCtx.Provider value={{ open, set, found: (id) => hits.has(id), grid }}>
      {items.length > 0 && (
        <div className="fold-tools">
          <span className="fold-count">
            {count} campaign{count === 1 ? "" : "s"}
          </span>
          {items.length > MANY && (
            <label className="fold-find">
              <Search size={15} aria-hidden />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a campaign or folder" aria-label="Find a campaign or folder" />
            </label>
          )}
          <span className="fold-right">
            {!grid && items.length > 1 && (
              <button type="button" className="btn ghost sm" onClick={() => set(items.map((x) => x.id), !anyOpen)}>
                {anyOpen ? "Collapse all" : "Expand all"}
              </button>
            )}
            <SelectButton />
            {count > 0 && (
              <span className="seg views" role="group" aria-label="View">
                <button type="button" className={cx(!grid && "on")} aria-pressed={!grid} aria-label="List" title="List" onClick={() => setGrid(false)}>
                  <List size={16} />
                </button>
                <button type="button" className={cx(grid && "on")} aria-pressed={grid} aria-label="Grid" title="Grid" onClick={() => setGrid(true)}>
                  <LayoutGrid size={15} />
                </button>
              </span>
            )}
          </span>
        </div>
      )}
      <div className={grid ? "clients camp-grid" : "folds"}>{children}</div>
      {hits.size === 0 && <p className="dim m-0 py-6 text-center">No campaign or folder called &ldquo;{query.trim()}&rdquo;.</p>}
    </FoldsCtx.Provider>
  );
}

/** One campaign: a row that folds open. */
export function Fold({ id, head, action, card, faded, children }: { /** What stands for it in the grid. Without one it stays a row. */ card?: ReactNode; id: number; head: ReactNode; /** A link at the end of the row. */ action?: ReactNode; faded?: boolean; children: ReactNode }) {
  const { open, set, found, grid } = useContext(FoldsCtx);
  const isOpen = open.get(id) ?? false;
  if (grid && card)
    return (
      <div className={cx("min-w-0", faded && "opacity-60")} hidden={!found(id)}>
        {card}
      </div>
    );
  return (
    <section className={cx("fold", isOpen && "open", faded && "opacity-60")} hidden={!found(id)}>
      <div className="fold-row">
        <button type="button" className="fold-head" aria-expanded={isOpen} aria-controls={`fold-${id}`} onClick={() => set([id], !isOpen)}>
          <ChevronRight size={17} className="fold-arrow" aria-hidden />
          {head}
        </button>
        {action}
      </div>
      <div id={`fold-${id}`} className="fold-body" hidden={!isOpen}>
        {children}
      </div>
    </section>
  );
}
