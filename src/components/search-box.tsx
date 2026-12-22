"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { quickSearch, type QuickHit } from "@/app/actions";
import { driveThumbnailUrl } from "@/lib/drive";
import { statusLabel, statusTone } from "@/lib/format";
import { Tag, cx } from "./ui";

/** Search every ad as you type. Enter opens the highlighted ad, or all results. "/" or Ctrl+K jumps here. */
export function SearchBox() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(pathname === "/search" ? (params.get("q") ?? "") : "");
  const [hits, setHits] = useState<QuickHit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef("");

  // Keyboard shortcut from anywhere that isn't a text field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Debounced quick results; only the newest answer is shown.
  useEffect(() => {
    const term = q.trim();
    latest.current = term;
    if (!term) {
      setHits([]);
      return;
    }
    const t = setTimeout(() => {
      start(async () => {
        const res = await quickSearch(term);
        if (latest.current === term) {
          setHits(res);
          setActive(-1);
        }
      });
    }, 160);
    return () => clearTimeout(t);
  }, [q]);

  function go(href: string) {
    setOpen(false);
    input.current?.blur();
    router.push(href);
  }

  const showAll = `/search?q=${encodeURIComponent(q.trim())}`;

  return (
    <div className="search" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <Search size={14} className="search-ic" />
      <input
        ref={input}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, hits.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, -1));
          } else if (e.key === "Enter" && q.trim()) {
            e.preventDefault();
            go(active >= 0 && hits[active] ? `/creatives/${hits[active].id}` : showAll);
          } else if (e.key === "Escape") {
            setOpen(false);
            input.current?.blur();
          }
        }}
        placeholder="Search ads"
        aria-label="Search ads"
        className="search-input"
      />
      {!q && <kbd className="search-kbd">/</kbd>}
      {open && q.trim() && (
        <div className="search-pop" role="listbox">
          {hits.length === 0 ? (
            <div className="dim px-3 py-3 text-[12px]">{pending ? "Searching…" : "No ads match."}</div>
          ) : (
            hits.map((h, i) => (
              <button
                key={h.id}
                type="button"
                role="option"
                aria-selected={i === active}
                className={cx("search-hit", i === active && "on")}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(`/creatives/${h.id}`)}
              >
                <span className="thumb-sm shrink-0">
                  {h.fileId && !h.fileId.startsWith("DEMO") && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={driveThumbnailUrl(h.fileId, 80)} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <Tag className="shrink-0">{h.code}</Tag>
                    <span className="truncate text-text">{h.title}</span>
                  </span>
                  <span className="dim block truncate text-[11px]">
                    {h.snippet ? (
                      <>
                        {h.snippet.field}: {h.snippet.text}
                      </>
                    ) : (
                      [h.client, h.campaign].filter(Boolean).join(" · ")
                    )}
                  </span>
                </span>
                <span className={cx("badge shrink-0", `t-${statusTone(h.status)}`)}>{statusLabel(h.status)}</span>
              </button>
            ))
          )}
          {hits.length > 0 && (
            <button type="button" className="search-all" onClick={() => go(showAll)}>
              See all results
            </button>
          )}
        </div>
      )}
    </div>
  );
}
