import Link from "next/link";
import { cx } from "./ui";

/** Review is one place: what's waiting, what went back, and everything anyone said. */
export function ReviewTabs({ on, waiting, changes }: { on: "waiting" | "changes" | "notes"; waiting: number; changes: number }) {
  return (
    <div className="seg">
      <Link href="/review" className={cx(on === "waiting" && "on")}>
        To review <span className="n">{waiting}</span>
      </Link>
      <Link href="/review?tab=changes" className={cx(on === "changes" && "on")}>
        Being changed <span className="n">{changes}</span>
      </Link>
      <Link href="/feedback" className={cx(on === "notes" && "on")}>
        All feedback
      </Link>
    </div>
  );
}
