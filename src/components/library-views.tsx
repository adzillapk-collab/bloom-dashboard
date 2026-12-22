import Link from "next/link";
import { Columns3, LayoutGrid } from "lucide-react";
import { cx } from "./ui";

/** The same ads two ways: as a grid of videos, or as columns by stage. */
export function LibraryViews({ view, clientId }: { view: "grid" | "board"; clientId?: number }) {
  const q = clientId ? `?client=${clientId}` : "";
  return (
    <div className="seg">
      <Link href={`/search${q}`} className={cx(view === "grid" && "on")}>
        <LayoutGrid size={15} /> Grid
      </Link>
      <Link href={`/board${q}`} className={cx(view === "board" && "on")}>
        <Columns3 size={15} /> Board
      </Link>
    </div>
  );
}
