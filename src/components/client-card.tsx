import type { ClientSummary } from "@/lib/client-summary";
import { driveThumbnailUrl } from "@/lib/drive";
import { HoverLink } from "./hover-link";
import { Badge, ClientMark } from "./ui";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** A client: their latest videos, their name, and what's waiting. */
export function ClientCard({ c, covers = [] }: { c: ClientSummary; covers?: string[] }) {
  return (
    <HoverLink href={`/clients/${c.id}`} className="clc" title={c.businessName || c.name}>
      <span className="clc-cover">
        {covers.length === 0 ? (
          <span className="clc-none">No videos yet</span>
        ) : (
          covers.map((id) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={id} src={driveThumbnailUrl(id, 200)} alt="" loading="lazy" referrerPolicy="no-referrer" />
          ))
        )}
      </span>
      <span className="clc-body">
        <ClientMark client={c} size={34} />
        <span className="min-w-0 flex-1">
          <span className="clc-name">{c.name}</span>
          <span className="clc-sub">
            {plural(c.ads, "ad")} · {plural(c.campaigns, "campaign")}
          </span>
        </span>
      </span>
      {c.review + c.changes + c.ready > 0 && (
        <span className="clc-tags">
          {c.review > 0 && <Badge tone="amber">{c.review} to review</Badge>}
          {c.changes > 0 && <Badge tone="red">{c.changes} change{c.changes === 1 ? "" : "s"}</Badge>}
          {c.ready > 0 && <Badge tone="green">{c.ready} to launch</Badge>}
        </span>
      )}
    </HoverLink>
  );
}
