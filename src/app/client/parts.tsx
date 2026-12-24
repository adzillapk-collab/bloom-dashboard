import type { ReactNode } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { ChevronRight, Folder, Play, X } from "lucide-react";
import type { ClientAd, ClientAdState, ClientArea } from "@/lib/client-area";
import { driveThumbnailUrl } from "@/lib/drive";
import type { Status } from "@/db/schema";
import type { Tone } from "@/lib/format";
import { openFolder } from "@/lib/folders";
import { FOLDS_COOKIE, VIEW_COOKIE, readFolds } from "@/lib/folds";
import { Fold, Folds } from "@/components/folds";
import { Pick, SelectAds } from "@/components/select-ads";
import { FolderTiles, Tile, folderSub } from "@/components/folder-tiles";
import { SideNav, UserMenu } from "@/components/sidebar";
import { Badge, Logo, cx } from "@/components/ui";

export const STATES: { key: ClientAdState; label: string; tone: Tone }[] = [
  { key: "waiting", label: "Waiting for you", tone: "amber" },
  { key: "changes", label: "Being changed", tone: "blue" },
  { key: "approved", label: "Approved", tone: "green" },
  { key: "live", label: "Live", tone: "violet" },
];
const STATUS_OF: Record<ClientAdState, Status> = { waiting: "client_review", changes: "revisions", approved: "approved", live: "live" };
const pickOf = (a: ClientAd) => ({ id: a.id, status: STATUS_OF[a.state], versionId: a.versionId });
const stateOf = (k: ClientAdState) => STATES.find((s) => s.key === k)!;

export const ClientState = ({ state }: { state: ClientAdState }) => <Badge tone={stateOf(state).tone}>{stateOf(state).label}</Badge>;

/** The same frame a partner gets, with the client's own campaigns where a partner has their clients. */
export function ClientShell({ area, campaignId, children }: { area: ClientArea; /** The campaign being looked at. */ campaignId?: number | null; children: ReactNode }) {
  const { viewer, client, campaigns, ads, link } = area;
  const waiting = ads.filter((a) => a.state === "waiting");
  return (
    <div className="app">
      <aside className="side">
        <Link href={link("/client")} className="brand">
          <Logo size={34} />
          <span className="brand-name">Bloom</span>
        </Link>
        <SideNav
          items={[
            { href: link("/client"), label: "Review", icon: "Eye", count: waiting.length, mine: waiting.length > 0, only: "/client" },
            { href: link("/client/videos"), label: "All videos", icon: "LayoutGrid", only: "/client/videos" },
          ]}
        />
        <div className={cx("tree", campaigns.length > 12 && "dense")}>
          {campaigns.length > 0 && (
            <div className="tree-group">
              <div className="tree-label">
                <span>Campaigns</span>
              </div>
              {campaigns.map((p) => {
                const n = waiting.filter((a) => a.campaignId === p.id).length;
                return (
                  <Link key={p.id} href={`/client/campaigns/${p.id}`} className={cx("nav tree-client", p.id === campaignId && "on")} title={p.name} aria-current={p.id === campaignId ? "page" : undefined}>
                    <Folder size={18} strokeWidth={1.8} />
                    <span className="truncate">{p.name}</span>
                    {n > 0 && (
                      <span className="n" title={`${n} waiting for you`}>
                        {n}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
        {viewer.preview ? (
          <div className="side-foot">
            <Link href={`/clients/${client.id}`} className="nav" title="Close preview">
              <X size={18} />
              <span className="lab">Close preview</span>
            </Link>
          </div>
        ) : (
          <UserMenu me={viewer.me} isTeam={false} />
        )}
      </aside>
      <div className="main">
        {viewer.preview && <div className="cl-preview">Preview: this is what {client.name} sees. The buttons only work for them.</div>}
        {children}
      </div>
    </div>
  );
}

export function VideoGrid({ ads }: { ads: ClientAd[] }) {
  const order = (a: ClientAd) => STATES.findIndex((s) => s.key === a.state);
  return (
    <div className="posts">
      {/* What needs them comes first. */}
      {[...ads]
        .sort((a, b) => order(a) - order(b))
        .map((a) => (
          <div key={a.id} className="pickable">
          <Link href={`/client/ads/${a.id}`} className="card">
            <div className="thumb">
              {a.fileId && !a.fileId.startsWith("DEMO") && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={driveThumbnailUrl(a.fileId, 400)} alt="" loading="lazy" referrerPolicy="no-referrer" />
              )}
              <span className="play">
                <span>
                  <Play size={18} fill="currentColor" className="ml-0.5" />
                </span>
              </span>
              {a.versionNumber > 1 && <span className="kind">V{a.versionNumber}</span>}
            </div>
            <div className="card-body">
              <div className="card-title">{a.title}</div>
              <div className="card-foot">
                <ClientState state={a.state} />
              </div>
            </div>
          </Link>
          <Pick ads={[pickOf(a)]} name={a.title} />
          </div>
        ))}
    </div>
  );
}

/** Lets a client tick several videos. Not in our preview: there, nothing can be clicked. */
export function ClientSelect({ area, children }: { area: ClientArea; children: ReactNode }) {
  return area.viewer.preview ? children : <SelectAds rules={{ client: true }}>{children}</SelectAds>;
}

/** A campaign's folders. */
export function ClientFolders({ folders, href }: { folders: { path: string; name: string; items: ClientAd[] }[]; href: (path: string) => string }) {
  return (
    <FolderTiles
      folders={folders.map((f) => ({
        href: href(f.path),
        name: f.name,
        files: f.items.map((a) => a.fileId),
        ads: f.items.map(pickOf),
        sub: folderSub(f.items.length, f.items.filter((a) => a.state === "waiting").length, f.items.filter((a) => a.state === "approved" || a.state === "live").length, "waiting for you"),
      }))}
    />
  );
}

/** Everything they have: campaigns that fold open to their folders and videos. */
export async function CampaignFolds({ area }: { area: ClientArea }) {
  const jar = await cookies();
  const folds = readFolds(jar.get(FOLDS_COOKIE)?.value);
  const rest = area.ads.filter((a) => !area.campaigns.some((p) => p.id === a.campaignId));
  const sections = [
    ...area.campaigns.map((p) => ({ id: p.id, name: p.name, ads: area.ads.filter((a) => a.campaignId === p.id) })),
    ...(rest.length ? [{ id: 0, name: area.campaigns.length ? "More videos" : "Videos", ads: rest }] : []),
  ];
  return (
    <Folds grid={jar.get(VIEW_COOKIE)?.value === "grid"} items={sections.map((s, i) => ({ id: s.id, open: folds.get(s.id) ?? i === 0, words: [s.name, ...new Set(s.ads.map((a) => a.folder))].join(" ") }))}>
      {sections.map((s) => {
        const { folders, loose } = openFolder(s.ads);
        const waiting = s.ads.filter((a) => a.state === "waiting").length;
        const done = s.ads.filter((a) => a.state === "approved" || a.state === "live").length;
        return (
          <Fold
            key={s.id}
            id={s.id}
            card={
              s.id > 0 && (
                <Tile href={`/client/campaigns/${s.id}`} name={s.name} files={s.ads.map((a) => a.fileId)} sub={folderSub(s.ads.length, waiting, done, "waiting for you")} progress={done / s.ads.length} ads={s.ads.map(pickOf)} />
              )
            }
            head={
              <>
                <Folder size={19} className="shelf-ic" aria-hidden />
                <span className="fold-name">{s.name}</span>
                <span className="fold-info">
                  {waiting > 0 && <span className="badge t-amber">{waiting} waiting for you</span>}
                  <span className="fold-done">
                    {done} of {s.ads.length} approved
                  </span>
                </span>
              </>
            }
            action={
              s.id > 0 && (
                <Link href={`/client/campaigns/${s.id}`} className="btn sm" aria-label={`Open ${s.name}`}>
                  Open
                </Link>
              )
            }
          >
            <ClientFolders folders={folders} href={(f) => `/client/campaigns/${s.id}?folder=${encodeURIComponent(f)}`} />
            {loose.length > 0 && <VideoGrid ads={loose} />}
          </Fold>
        );
      })}
    </Folds>
  );
}

/** One group per campaign, with a way into it. */
export function CampaignShelves({ area, ads }: { area: ClientArea; ads: ClientAd[] }) {
  const { campaigns } = area;
  const loose = ads.filter((a) => !campaigns.some((p) => p.id === a.campaignId));
  return (
    <>
      {campaigns.map((p) => {
        const mine = ads.filter((a) => a.campaignId === p.id);
        if (mine.length === 0) return null;
        return (
          <section key={p.id} className="shelf">
            <div className="shelf-head">
              <Folder size={19} className="shelf-ic" aria-hidden />
              <h2>
                <Link href={`/client/campaigns/${p.id}`}>{p.name}</Link>
              </h2>
              <Link href={`/client/campaigns/${p.id}`} className="btn sm">
                Open <ChevronRight size={14} />
              </Link>
            </div>
            <VideoGrid ads={mine} />
          </section>
        );
      })}
      {loose.length > 0 && (
        <section className="shelf">
          <div className="shelf-head">
            <h2>{campaigns.length ? "More videos" : "Videos"}</h2>
          </div>
          <VideoGrid ads={loose} />
        </section>
      )}
    </>
  );
}
