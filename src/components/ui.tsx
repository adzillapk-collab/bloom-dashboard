import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import type { Member, Status } from "@/db/schema";
import { driveThumbnailUrl } from "@/lib/drive";
import { formatDue, initials, statusLabel, statusTone, timeAgo, type Tone } from "@/lib/format";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export type ButtonVariant = "default" | "primary" | "success" | "danger" | "ghost";

export function btnClass(variant: ButtonVariant = "default", opts: { sm?: boolean; icon?: boolean; block?: boolean } = {}) {
  return cx("btn", variant !== "default" && variant, opts.sm && "sm", opts.icon && "icon", opts.block && "block");
}

type BtnOpts = { variant?: ButtonVariant; sm?: boolean; icon?: boolean; block?: boolean };

export function Button({ variant, sm, icon, block, className, type = "button", ...props }: ComponentProps<"button"> & BtnOpts) {
  return <button type={type} className={cx(btnClass(variant, { sm, icon, block }), className)} {...props} />;
}

export function ButtonLink({ variant, sm, icon, block, className, ...props }: ComponentProps<typeof Link> & BtnOpts) {
  return <Link className={cx(btnClass(variant, { sm, icon, block }), className)} {...props} />;
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cx("input", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cx("textarea", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cx("select", className)} {...props} />;
}

export function Field({
  label,
  hint,
  htmlFor,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("field", className)}>
      <label className="lbl" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

/** Sticky page header: title, one-line context, and the page's actions on the right. */
export function TopBar({ title, sub, children, before }: { title: ReactNode; sub?: ReactNode; children?: ReactNode; before?: ReactNode }) {
  return (
    <header className="top">
      {before}
      <div className="titles">
        <h1>{title}</h1>
        {sub && <span className="sub">{sub}</span>}
      </div>
      <div className="spacer" />
      {children}
    </header>
  );
}

export function Panel({
  title,
  sub,
  action,
  children,
  className,
  flush,
}: {
  title?: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <section className={cx("panel", className)}>
      {(title || action) && (
        <div className="panel-head">
          <h2>{title}</h2>
          {sub && <span className="sub">{sub}</span>}
          <div className="spacer" />
          {action}
        </div>
      )}
      {flush ? children : <div className="panel-body">{children}</div>}
    </section>
  );
}

export function Badge({ tone = "grey", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx("badge", `t-${tone}`)}>{children}</span>;
}

export function StatusBadge({ status }: { status: Status }) {
  return <Badge tone={statusTone(status)}>{statusLabel(status)}</Badge>;
}

export function Tag({ children, className, title }: { children: ReactNode; className?: string; title?: string }) {
  return (
    <span className={cx("tag", className)} title={title}>
      {children}
    </span>
  );
}

export function Avatar({ member, size = 22 }: { member: Pick<Member, "name" | "color"> | null; size?: number }) {
  if (!member) {
    return (
      <span className="avatar none" title="Unassigned" style={{ width: size, height: size, fontSize: size * 0.45 }}>
        ?
      </span>
    );
  }
  return (
    <span className="avatar" title={member.name} style={{ width: size, height: size, background: member.color, fontSize: size * 0.4 }}>
      {initials(member.name)}
    </span>
  );
}

export function Due({ due }: { due: string | null }) {
  const d = formatDue(due);
  if (!d) return null;
  return <span className={cx("due", d.overdue && "late", d.soon && "soon")}>{d.label}</span>;
}

export function EmptyState({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="emptystate">
      <b>{title}</b>
      {children}
      {actions && <div className="acts">{actions}</div>}
    </div>
  );
}

const MARKS = ["#2a8f7c", "#e8667a", "#6b57d6", "#d9812f", "#2f7fd6", "#4d9a4a", "#b3549f", "#5a6b86"];

/** A client's square, always the same colour. */
export function ClientMark({ client, size = 22 }: { client: { id: number; name: string }; size?: number }) {
  return (
    <span className="mark" aria-hidden style={{ width: size, height: size, fontSize: size * 0.48, background: MARKS[client.id % MARKS.length] }}>
      {client.name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** A small still of a video. */
export function Thumb({ fileId, className }: { fileId: string; className?: string }) {
  return (
    <span className={cx("thumb-sm", className)}>
      {fileId && !fileId.startsWith("DEMO") && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={driveThumbnailUrl(fileId, 200)} alt="" decoding="async" referrerPolicy="no-referrer" />
      )}
    </span>
  );
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg className="logo" style={{ width: size, height: size }} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="9" fill="#1b1b1f" />
      <path d="M12.5 10.2v11.6c0 .8.9 1.3 1.6.9l9-5.8c.6-.4.6-1.4 0-1.8l-9-5.8c-.7-.4-1.6.1-1.6.9z" fill="#fff" />
    </svg>
  );
}

/**
 * "5m ago". Rendered on the server and again in the browser a moment later, so the two can
 * differ by a minute; that's expected, so React is told not to rebuild the page over it.
 */
export function Ago({ date }: { date: Date | string }) {
  return <span suppressHydrationWarning>{timeAgo(date)}</span>;
}
