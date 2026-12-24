import Link from "next/link";
import { Folder } from "lucide-react";
import { driveThumbnailUrl } from "@/lib/drive";
import { Pick, type PickAd } from "./select-ads";

export type FolderTile = { href: string; name: string; /** The videos inside, for the cover. */ files: string[]; /** One quiet line: "6 videos · 2 in review". */ sub: string; /** The ads inside, to select them all by the folder. */ ads?: PickAd[]; /** Share approved, 0 to 1, as a bar. */ progress?: number };

/** A campaign's folders: a cover, a name and what's inside. The videos are one click further. */
export function FolderTiles({ folders }: { folders: FolderTile[] }) {
  if (folders.length === 0) return null;
  return (
    <div className="clients tiles">
      {folders.map((f) => (
        <Tile key={f.href} {...f} />
      ))}
    </div>
  );
}

/** One folder, or in the grid view one campaign. */
export function Tile(f: FolderTile) {
        const covers = [...new Set(f.files.filter((id) => id && !id.startsWith("DEMO")))].slice(0, 3);
        return (
          <div className="pickable">
          <Link href={f.href} className="clc">
            <span className="clc-cover">
              {covers.length ? (
                covers.map((id) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={id} src={driveThumbnailUrl(id, 240)} alt="" loading="lazy" referrerPolicy="no-referrer" />
                ))
              ) : (
                <span className="clc-none">No video yet</span>
              )}
            </span>
            <span className="clc-body">
              <Folder size={20} className="shelf-ic" aria-hidden />
              <span className="min-w-0">
                <span className="clc-name">{f.name}</span>
                <span className="clc-sub">{f.sub}</span>
              </span>
            </span>
            {f.progress !== undefined && (
              <span className="stagebar" aria-hidden>
                <i style={{ width: `${f.progress * 100}%` }} />
              </span>
            )}
          </Link>
          {f.ads && <Pick ads={f.ads} name={f.name} />}
          </div>
        );
}

/** "6 videos · 2 in review", "6 videos · all approved" */
export function folderSub(total: number, waiting: number, done: number, waitingLabel = "in review") {
  const state = waiting > 0 ? `${waiting} ${waitingLabel}` : done === total ? "all approved" : `${done} approved`;
  return `${total} video${total === 1 ? "" : "s"} · ${state}`;
}
