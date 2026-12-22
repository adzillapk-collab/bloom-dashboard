import Link from "next/link";
import { Layers, MessageSquare } from "lucide-react";
import type { CreativeRow } from "@/lib/queries";
import { Avatar, Badge, Due, Tag } from "./ui";

/** Board card: ID, title, what it is, who has it. */
export function KCard({ c, showClient = true }: { c: CreativeRow; showClient?: boolean }) {
  const meta = [showClient && c.client.name, c.project?.name, c.format].filter(Boolean).join(" · ");
  return (
    <Link href={`/creatives/${c.id}`} className="kcard">
      <div className="kcard-top">
        <Tag>{c.code}</Tag>
        <div className="spacer" />
        <Due due={c.dueDate} />
      </div>
      <div className="kcard-title">{c.title}</div>
      {meta && <div className="kcard-meta">{meta}</div>}
      {c.variantNote && <div className="kcard-meta">Variation: {c.variantNote}</div>}
      {c.status === "revisions" && (
        <div className="mt-2">
          <Badge tone="red">Changes requested</Badge>
        </div>
      )}
      <div className="kcard-foot">
        <Avatar member={c.assignee} size={18} />
        <span className="truncate">{c.assignee?.name ?? "Unassigned"}</span>
        <div className="spacer" />
        {c.versionCount > 0 && (
          <span className="stat" title="Latest version">
            <Layers size={12} />V{c.versionCount}
          </span>
        )}
        {c.openComments > 0 && (
          <span className="stat" title="Open feedback">
            <MessageSquare size={12} />
            {c.openComments}
          </span>
        )}
      </div>
    </Link>
  );
}
