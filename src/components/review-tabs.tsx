import Link from "next/link";
import { cx } from "./ui";

/** Review is one place: what's waiting, what went back, and everything anyone said. */
export function ReviewTabs({ on, waiting, changes, client = 0 }: { on: "waiting" | "client" | "changes" | "notes"; waiting: number; changes: number; client?: number }) {
  return (
    <div className="seg">
      <Link href="/review" className={cx(on === "waiting" && "on")}>
        To review <span className="n">{waiting}</span>
      </Link>
      {(client > 0 || on === "client") && (
        <Link href="/review?tab=client" className={cx(on === "client" && "on")}>
          With clients <span className="n">{client}</span>
        </Link>
      )}
      <Link href="/review?tab=changes" className={cx(on === "changes" && "on")}>
        Being changed <span className="n">{changes}</span>
      </Link>
      <Link href="/feedback" className={cx(on === "notes" && "on")}>
        All feedback
      </Link>
    </div>
  );
}
