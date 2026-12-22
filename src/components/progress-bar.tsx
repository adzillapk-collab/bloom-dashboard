import type { Status } from "@/db/schema";

/** How much of a campaign is approved. The coloured part is finished work, nothing else. */
export function StageBar({ counts, total }: { counts: Record<Status, number>; total: number }) {
  const done = counts.approved + counts.live;
  return (
    <div className="stagebar" title={`${done} of ${total} approved`}>
      {done > 0 && <i style={{ width: `${(done / total) * 100}%` }} />}
    </div>
  );
}
