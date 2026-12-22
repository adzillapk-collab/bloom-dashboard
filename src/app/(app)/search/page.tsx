import type { Metadata } from "next";
import Link from "next/link";
import { getClients, searchCreatives } from "@/lib/queries";
import { requireMember } from "@/lib/session";
import { visibleClientIds } from "@/lib/access";
import { isTeamRole, statusesFor } from "@/lib/format";
import { Button, EmptyState, Input, Select, TopBar, cx } from "@/components/ui";
import { AutoSubmit } from "@/components/auto-submit";
import { AdCard } from "@/components/ad-card";

type Search = { q?: string; client?: string; show?: string; imported?: string; variations?: string; updated?: string; described?: string };
type Params = { searchParams: Promise<Search> };

export const dynamic = "force-dynamic";

const LIMIT = 120;

export async function generateMetadata({ searchParams }: Params): Promise<Metadata> {
  const q = (await searchParams).q?.trim();
  return { title: q ? `${q} · All ads` : "All ads" };
}

/** Every ad ever made, newest first. Search it, or narrow it to a client, the originals or the winners. */
export default async function AllAdsPage({ searchParams }: Params) {
  const me = await requireMember();
  const team = isTeamRole(me.role);
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 200);
  const clientId = Number(sp.client) || undefined;
  const show = sp.show === "originals" || (sp.show === "winners" && team) ? sp.show : undefined;
  const ids = await visibleClientIds(me);
  const [hits, allClients] = await Promise.all([searchCreatives({ query: q, limit: LIMIT, clientIds: ids, clientId, show }), getClients()]);
  const clientList = ids ? allClients.filter((c) => ids.includes(c.id)) : allClients;
  const allowed = statusesFor(me.role);

  const href = (next: "originals" | "winners" | undefined) => {
    const p = new URLSearchParams();
    Object.entries({ q, client: sp.client, show: next }).forEach(([k, v]) => v && p.set(k, v));
    return `/search${p.size ? `?${p}` : ""}`;
  };
  const added = [
    [sp.imported, "ad"],
    [sp.variations, "variation"],
    [sp.updated, "new version"],
  ]
    .filter(([n]) => Number(n) > 0)
    .map(([n, label]) => `${Number(n)} ${label}${Number(n) === 1 ? "" : "s"}`);
  const described = Number(sp.described) || 0;

  return (
    <>
      <TopBar title="All ads" sub={`${hits.length}${hits.length === LIMIT ? "+" : ""} ad${hits.length === 1 ? "" : "s"}${q ? ` for "${q}"` : ", newest first"}`}>
        <div className="seg">
          <Link href={href(undefined)} className={cx(!show && "on")}>
            All
          </Link>
          <Link href={href("originals")} className={cx(show === "originals" && "on")} title="Without their variations">
            Originals
          </Link>
          {team && (
            <Link href={href("winners")} className={cx(show === "winners" && "on")}>
              Winners
            </Link>
          )}
        </div>
        <form action="/search" className="flex gap-2">
          <AutoSubmit />
          {show && <input type="hidden" name="show" value={show} />}
          {clientList.length > 1 && (
            <Select name="client" defaultValue={sp.client ?? ""} aria-label="Client" className="!w-40">
              <option value="">All clients</option>
              {clientList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
          <Input name="q" defaultValue={q} key={q} placeholder="Code, hook, or what's in the video" aria-label="Search ads" className="!w-60" />
          <Button type="submit">Search</Button>
        </form>
      </TopBar>
      <div className="content wide">
        {(added.length > 0 || described > 0) && (
          <div className="box mb-4 text-[12.5px] text-green">
            {added.length > 0 && `Added ${added.join(", ")}. `}
            {described > 0 && `Filled in what's in ${described} existing ad${described === 1 ? "" : "s"}.`}
          </div>
        )}
        {hits.length === 0 ? (
          show === "winners" && !q ? (
            <EmptyState title="No winners yet.">Open an ad that&apos;s live and doing well, and click Winner. It collects here, ready for variations.</EmptyState>
          ) : (
            <EmptyState title={q ? `No ads match "${q}".` : "No ads yet."}>
              {q ? "An ad is findable by what's in it once it has Claude's descriptions, or you've filled in What's in this ad on its page." : null}
            </EmptyState>
          )
        ) : (
          <div className="posts">
            {hits.map((c) => (
              <div key={c.id} className="flex min-w-0 flex-col gap-1.5">
                <AdCard
                  ad={{
                    id: c.id,
                    code: c.code,
                    title: c.title,
                    status: c.status,
                    versionCount: c.versionCount,
                    latestFileId: c.latestFileId,
                    openComments: c.openComments,
                    variantNote: c.variantNote,
                    variations: c.variations,
                    winner: team && c.winner,
                  }}
                  allowed={allowed}
                />
                <div className="dim px-1 text-[11.5px] leading-snug">
                  <Link href={c.project ? `/campaigns/${c.project.id}` : `/clients/${c.client.id}`} className="hover:text-text">
                    {c.client.name}
                    {c.project ? ` · ${c.project.name}` : ""}
                  </Link>
                  {c.snippet && (
                    <div className="mt-0.5 line-clamp-3">
                      <span className="text-text-2">{c.snippet.field}:</span> {c.snippet.text}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
