import Link from "next/link";
import type { ProjectRow } from "@/lib/queries";
import { driveThumbnailUrl } from "@/lib/drive";
import { Badge, ClientMark, Due, cx } from "./ui";
import { StageBar } from "./progress-bar";

const SKIES = ["sky", "sky b", "sky c"];

/** A campaign at a glance: its videos, its name, how far along it is, and the one thing it's waiting for. */
export function CampaignCard({ p, covers, showClient = true }: { p: ProjectRow; covers: string[]; showClient?: boolean }) {
  const done = p.counts.approved + p.counts.live;
  const badge = p.archived ? (
    <Badge>Archived</Badge>
  ) : p.counts.revisions ? (
    <Badge tone="red">{p.counts.revisions} need changes</Badge>
  ) : p.counts.review ? (
    <Badge tone="amber">{p.counts.review} to review</Badge>
  ) : p.counts.approved ? (
    <Badge tone="green">{p.counts.approved} to launch</Badge>
  ) : p.total > 0 && p.counts.live === p.total ? (
    <Badge tone="violet">Live</Badge>
  ) : null;
  return (
    <Link href={`/campaigns/${p.id}`} className={cx("cc", p.archived && "opacity-60")}>
      <div className={cx("cc-cover", covers.length === 0 && SKIES[p.id % 3])}>
        {covers.slice(0, 3).map((id) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={id} src={driveThumbnailUrl(id, 400)} alt="" loading="lazy" referrerPolicy="no-referrer" />
        ))}
        {badge}
      </div>
      <div className="cc-body">
        <div className="cc-title">{p.name}</div>
        {showClient && (
          <div className="cc-client">
            <ClientMark client={p.client} size={18} />
            <span className="truncate">{p.client.name}</span>
          </div>
        )}
        <div className="cc-foot">
          {p.total > 0 && (
            <div className="mb-2">
              <StageBar counts={p.counts} total={p.total} />
            </div>
          )}
          <div className="flex items-center gap-2">
            <span>{p.total === 0 ? "No ads yet" : `${done} of ${p.total} approved`}</span>
            <span className="spacer" />
            <Due due={p.dueDate} />
          </div>
        </div>
      </div>
    </Link>
  );
}

/** Up to three stills per campaign, from its ads. */
export function coversOf(rows: { projectId: number | null; latestFileId: string }[]) {
  const map = new Map<number, string[]>();
  for (const r of rows) {
    if (!r.projectId || !r.latestFileId || r.latestFileId.startsWith("DEMO")) continue;
    const list = map.get(r.projectId) ?? [];
    if (list.length < 3 && !list.includes(r.latestFileId)) map.set(r.projectId, [...list, r.latestFileId]);
  }
  return (id: number) => map.get(id) ?? [];
}
