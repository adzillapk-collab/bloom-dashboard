import type { Status } from "@/db/schema";

/** One bar split by stage, so a project's state reads at a glance. */
const ORDER: { key: Status; color: string; label: string }[] = [
  { key: "live", color: "var(--violet)", label: "live" },
  { key: "approved", color: "var(--green)", label: "ready" },
  { key: "review", color: "var(--amber)", label: "in review" },
  { key: "revisions", color: "var(--red)", label: "changes" },
  { key: "editing", color: "var(--blue)", label: "editing" },
  { key: "brief", color: "var(--text-4)", label: "to do" },
];

export function StageBar({ counts, total }: { counts: Record<Status, number>; total: number }) {
  return (
    <div className="stagebar" title={ORDER.filter((o) => counts[o.key]).map((o) => `${counts[o.key]} ${o.label}`).join(" · ")}>
      {total > 0 &&
        ORDER.map((o) =>
          counts[o.key] ? <i key={o.key} style={{ width: `${(counts[o.key] / total) * 100}%`, background: o.color }} /> : null,
        )}
    </div>
  );
}

export function StageSummary({ counts }: { counts: Record<Status, number> }) {
  const parts = ORDER.filter((o) => counts[o.key]).map((o) => `${counts[o.key]} ${o.label}`);
  return <span className="dim text-[12px]">{parts.length ? parts.join(" · ") : "Empty"}</span>;
}
