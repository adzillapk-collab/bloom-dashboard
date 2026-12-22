import Link from "next/link";
import type { CreativeRow } from "@/lib/queries";
import { Due, Thumb } from "./ui";

/** Board card: the video, its name, and whose it is. */
export function KCard({ c, showClient = true }: { c: CreativeRow; showClient?: boolean }) {
  return (
    <Link href={`/creatives/${c.id}`} className="kcard">
      <Thumb fileId={c.latestFileId} />
      <div className="min-w-0 flex-1">
        <div className="kcard-title">{c.title}</div>
        <div className="kcard-meta">{[showClient && c.client.name, c.assignee?.name].filter(Boolean).join(" · ") || c.code}</div>
        {c.status === "revisions" ? <div className="text-[13px] font-medium text-red">Changes requested</div> : <Due due={c.dueDate} />}
      </div>
    </Link>
  );
}
