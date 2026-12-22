import Link from "next/link";
import { Columns3, Play } from "lucide-react";
import type { CreativeRow } from "@/lib/queries";
import { driveThumbnailUrl } from "@/lib/drive";
import { statusLabel, statusTone } from "@/lib/format";
import { cx } from "./ui";

/** Above the video: every variation one click away, so you can flick through them without going back. */
export function VariationStrip({ family, current }: { family: CreativeRow[]; current: number }) {
  if (family.length < 2) return null;
  const items = [...family].sort((a, b) => a.variantLetter.length - b.variantLetter.length || a.variantLetter.localeCompare(b.variantLetter));
  const root = items.find((f) => !f.parentId)?.id ?? current;
  return (
    <nav className="vstrip" aria-label="Variations of this ad">
      <div className="vstrip-list">
        {items.map((f) => (
          <Link key={f.id} href={`/creatives/${f.id}`} scroll={false} className={cx("vs", f.id === current && "on")} aria-current={f.id === current ? "page" : undefined}>
            <span className="vs-thumb">
              {f.latestFileId && !f.latestFileId.startsWith("DEMO") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={driveThumbnailUrl(f.latestFileId, 200)} alt="" referrerPolicy="no-referrer" />
              ) : (
                <Play size={13} className="text-text-4" />
              )}
            </span>
            <span className="min-w-0">
              <span className="vs-note">
                <b>{f.variantLetter || "A"}</b> {f.parentId ? f.variantNote || f.title : "Original"}
              </span>
              <span className="vs-status">
                <i className={`dot-${statusTone(f.status)}`} /> {statusLabel(f.status)}
              </span>
            </span>
          </Link>
        ))}
      </div>
      <Link href={`/compare/${root}`} className="btn sm">
        <Columns3 size={14} /> Side by side
      </Link>
    </nav>
  );
}
