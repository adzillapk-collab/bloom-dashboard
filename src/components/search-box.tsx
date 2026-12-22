"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Folder, Search } from "lucide-react";
import { quickSearch, type QuickResults } from "@/app/actions";
import { driveThumbnailUrl } from "@/lib/drive";
import { statusLabel, statusTone } from "@/lib/format";
import { ClientMark, cx } from "./ui";

const NONE: QuickResults = { clients: [], campaigns: [], ads: [] };

/** Find a client, campaign or ad as you type. Enter opens the highlighted one, or all matching ads. "/" or Ctrl+K jumps here. */
export function SearchBox() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(pathname === "/search" ? (params.get("q") ?? "") : "");
  const [found, setFound] = useState<QuickResults>(NONE);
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
      setFound(NONE);
      return;
    }
    const t = setTimeout(() => {
      start(async () => {
        const res = await quickSearch(term);
        if (latest.current === term) {
          setFound(res);
          // Typing a client's name and pressing Enter goes straight to them.
          setActive(res.clients[0]?.name.toLowerCase().startsWith(term.toLowerCase()) ? 0 : -1);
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

  // One list for the arrow keys, in the order they're shown.
  const hrefs = [...found.clients.map((c) => `/clients/${c.id}`), ...found.campaigns.map((c) => `/campaigns/${c.id}`), ...found.ads.map((h) => `/creatives/${h.id}`)];
  const option = (i: number) => ({
    type: "button" as const,
    role: "option",
    "aria-selected": i === active,
    className: cx("search-hit", i === active && "on"),
    // Move, not enter: results opening under a resting mouse must not take the highlight.
    onMouseMove: () => setActive(i),
    onClick: () => go(hrefs[i]),
  });
  const firstAd = found.clients.length + found.campaigns.length;

  const showAll = `/search?q=${encodeURIComponent(q.trim())}`;

  return (
    <div className="search" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <Search size={16} className="search-ic" />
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
            setActive((a) => Math.min(a + 1, hrefs.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, -1));
          } else if (e.key === "Enter" && q.trim()) {
            e.preventDefault();
            go(hrefs[active] ?? showAll);
          } else if (e.key === "Escape") {
            setOpen(false);
            input.current?.blur();
          }
        }}
        placeholder="Search clients, ads"
        aria-label="Search clients, campaigns and ads"
        className="search-input"
      />
      {!q && <kbd className="search-kbd">/</kbd>}
      {open && q.trim() && (
        <div className="search-pop" role="listbox">
          {hrefs.length === 0 && <div className="dim px-3 py-3 text-[13px]">{pending ? "Searching…" : "Nothing matches. Try fewer words."}</div>}
          {found.clients.length > 0 && <div className="search-head">Clients</div>}
          {found.clients.map((c, i) => (
            <button key={`c${c.id}`} {...option(i)}>
              <span className="search-mark">
                <ClientMark client={c} size={30} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{c.name}</span>
                <span className="dim block truncate text-[13px]">
                  {[c.businessName !== c.name && c.businessName, `${c.campaigns} campaign${c.campaigns === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
                </span>
              </span>
            </button>
          ))}
          {found.campaigns.length > 0 && <div className="search-head">Campaigns</div>}
          {found.campaigns.map((c, i) => (
            <button key={`p${c.id}`} {...option(found.clients.length + i)}>
              <span className="search-mark text-text-3">
                <Folder size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{c.name}</span>
                <span className="dim block truncate text-[13px]">
                  {c.client} · {c.ads} ad{c.ads === 1 ? "" : "s"}
                </span>
              </span>
            </button>
          ))}
          {found.ads.length > 0 && <div className="search-head">Ads</div>}
          {found.ads.map((h, i) => (
              <button key={h.id} {...option(firstAd + i)}>
                <span className="thumb-sm shrink-0">
                  {h.fileId && !h.fileId.startsWith("DEMO") && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={driveThumbnailUrl(h.fileId, 80)} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{h.title}</span>
                  <span className="dim block truncate text-[13px]">
                    {h.snippet ? (
                      <>
                        {h.snippet.field}: {h.snippet.text}
                      </>
                    ) : (
                      [h.client, h.code].filter(Boolean).join(" · ")
                    )}
                  </span>
                </span>
                <span className={cx("badge shrink-0", `t-${statusTone(h.status)}`)}>{statusLabel(h.status)}</span>
              </button>
          ))}
          {found.ads.length > 0 && (
            <button type="button" className="search-all" onClick={() => go(showAll)}>
              See all matching ads
            </button>
          )}
        </div>
      )}
    </div>
  );
}
