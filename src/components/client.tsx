"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { copyText } from "@/lib/copy";
import { createPortal, useFormStatus } from "react-dom";
import Link from "next/link";
import { Check, Copy, X } from "lucide-react";
import { Button, cx, type ButtonVariant } from "./ui";
import type { ActionState } from "@/app/actions";

// ---------------------------------------------------------------- toast

type ToastFn = (message: string, kind?: "ok" | "err") => void;
const ToastCtx = createContext<ToastFn>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; kind: "ok" | "err"; show: boolean }>({ msg: "", kind: "ok", show: false });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toast = useCallback<ToastFn>((msg, kind = "ok") => {
    clearTimeout(timer.current);
    setT({ msg, kind, show: true });
    timer.current = setTimeout(() => setT((s) => ({ ...s, show: false })), kind === "err" ? 4500 : 2600);
  }, []);
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className={cx("toast", t.show && "show", t.kind === "err" && "err")} role="status" aria-live="polite">
        <span className="ic">{t.kind === "err" ? <X size={11} strokeWidth={3} /> : <Check size={11} strokeWidth={3} />}</span>
        <span>{t.msg}</span>
      </div>
    </ToastCtx.Provider>
  );
}

// ---------------------------------------------------------------- buttons

export function SubmitButton({
  children,
  pendingText,
  variant = "primary",
  sm,
  block,
  disabled,
}: {
  children: ReactNode;
  pendingText?: string;
  variant?: ButtonVariant;
  sm?: boolean;
  block?: boolean;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} sm={sm} block={block} disabled={pending || disabled}>
      {pending ? (pendingText ?? "Saving…") : children}
    </Button>
  );
}

/** Runs a server action on click and confirms the result with a toast. */
export function ActionButton({
  action,
  children,
  success,
  confirm,
  variant = "default",
  sm,
  block,
  disabled,
  title,
}: {
  action: () => Promise<ActionState | void>;
  children: ReactNode;
  success?: string;
  confirm?: string;
  variant?: ButtonVariant;
  sm?: boolean;
  block?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [armed, setArmed] = useState(false);
  return (
    <Button
      variant={armed ? "danger" : variant}
      sm={sm}
      block={block}
      title={title}
      disabled={pending || disabled}
      onClick={() => {
        if (confirm && !armed) {
          setArmed(true);
          setTimeout(() => setArmed(false), 4000);
          return;
        }
        setArmed(false);
        start(async () => {
          const res = await action();
          if (res && res.error) toast(res.error, "err");
          else if (res && res.notice) toast(res.notice);
          else if (success) toast(success);
        });
      }}
    >
      {pending ? "Working…" : armed ? confirm : children}
    </Button>
  );
}

export function CopyButton({ text, label, className, done = "Ad name copied" }: { text: string; label?: string; className?: string; /** What the toast says. */ done?: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title="Copy"
      aria-label={label ?? "Copy"}
      className={cx("btn sm ghost", !label && "icon", className)}
      onClick={async () => {
        await copyText(text);
        setCopied(true);
        toast(done);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check size={14} className="text-green" /> : <Copy size={14} />}
      {label && <span>{label}</span>}
    </button>
  );
}

/** Watches a useActionState result: toasts success once, returns the current error to show inline. */
export function useActionFeedback(state: ActionState, success?: string, onOk?: () => void) {
  const toast = useToast();
  const last = useRef<ActionState>(undefined);
  useEffect(() => {
    if (!state || state === last.current) return;
    last.current = state;
    if (state.ok) {
      if (success) toast(success);
      onOk?.();
    }
  }, [state, success, toast, onOk]);
  return state?.error ?? null;
}

// ---------------------------------------------------------------- layout pieces

const MenuCtx = createContext<() => void>(() => {});

/** A button that opens a short list. Closes on a choice, Escape, or a click elsewhere. */
export function Menu({
  trigger,
  label,
  className = "btn",
  side,
  up,
  block,
  children,
}: {
  trigger: ReactNode;
  label?: string;
  className?: string;
  side?: "left";
  up?: boolean;
  block?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const close = useCallback(() => setOpen(false), []);
  return (
    <div className={cx("menu", block && "block")} ref={ref}>
      <button type="button" className={className} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((o) => !o)}>
        {trigger}
      </button>
      {open && (
        <div className={cx("menu-pop", side === "left" && "left", up && "up")} role="menu">
          <MenuCtx.Provider value={close}>{children}</MenuCtx.Provider>
        </div>
      )}
    </div>
  );
}

/** The same list, opened by a right-click at the pointer. Arrow keys move through it. */
export function ContextMenu({ at, label, onClose, children }: { at: { x: number; y: number }; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    // Kept inside the window, whichever corner was clicked.
    el.style.left = `${Math.max(8, Math.min(at.x, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(at.y, window.innerHeight - el.offsetHeight - 8))}px`;
  }, [at]);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    const away = (e: Event) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        from?.focus({ preventScroll: true });
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const items = [...(ref.current?.querySelectorAll<HTMLElement>(".mi") ?? [])];
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.key === "ArrowDown" ? i + 1 : i < 0 ? -1 : i - 1;
      items.at(next % items.length)?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("scroll", away, true);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("scroll", away, true);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);
  return createPortal(
    <div className="menu-pop at" role="menu" aria-label={label} tabIndex={-1} ref={ref} onContextMenu={(e) => e.preventDefault()}>
      <MenuCtx.Provider value={onClose}>{children}</MenuCtx.Provider>
    </div>,
    document.body,
  );
}

const itemBody = (icon: ReactNode, children: ReactNode, hint?: ReactNode) => (
  <>
    {icon}
    <span className="min-w-0">
      {children}
      {hint && <small>{hint}</small>}
    </span>
  </>
);

type ItemProps = { icon?: ReactNode; hint?: ReactNode; children: ReactNode };

export function MenuButton({ icon, hint, children, onClick, danger }: ItemProps & { onClick: () => void; danger?: boolean }) {
  const close = useContext(MenuCtx);
  return (
    <button
      type="button"
      role="menuitem"
      className={cx("mi", danger && "red")}
      onClick={() => {
        close();
        onClick();
      }}
    >
      {itemBody(icon, children, hint)}
    </button>
  );
}

/** A page of ours, or (starting with http) another site in a new tab. */
export function MenuLink({ icon, hint, children, href }: ItemProps & { href: string }) {
  const close = useContext(MenuCtx);
  const props = { role: "menuitem", className: "mi", onClick: close };
  return href.startsWith("http") ? (
    <a {...props} href={href} target="_blank" rel="noreferrer">
      {itemBody(icon, children, hint)}
    </a>
  ) : (
    <Link {...props} href={href}>
      {itemBody(icon, children, hint)}
    </Link>
  );
}

export function MenuCopy({ icon, hint, children, text, done }: ItemProps & { text: string; done: string }) {
  const toast = useToast();
  return (
    <MenuButton icon={icon ?? <Copy size={16} />} hint={hint} onClick={() => void copyText(text).then(() => toast(done))}>
      {children}
    </MenuButton>
  );
}

/** Runs a server action. With confirm, it asks in place first. */
export function MenuAction({ icon, hint, children, action, success, confirm, danger }: ItemProps & { action: () => Promise<ActionState | void>; success?: string; confirm?: string; danger?: boolean }) {
  const close = useContext(MenuCtx);
  const toast = useToast();
  const [armed, setArmed] = useState(false);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      role="menuitem"
      className={cx("mi", (danger || armed) && "red")}
      disabled={pending}
      onClick={() => {
        if (confirm && !armed) return setArmed(true);
        start(async () => {
          const res = await action();
          if (res?.error) toast(res.error, "err");
          else if (res?.notice || success) toast((res?.notice || success)!);
          close();
        });
      }}
    >
      {itemBody(icon, pending ? "Working…" : armed ? confirm : children, armed ? "Click again to confirm" : hint)}
    </button>
  );
}

export const MenuLine = () => <div className="mi-line" />;

/** Tabs inside one panel, for things you look at now and then. */
export function Tabs({ tabs, initial }: { tabs: { key: string; label: ReactNode; body: ReactNode }[]; initial?: string }) {
  const [on, setOn] = useState(initial ?? tabs[0]?.key);
  return (
    <>
      <div className="panel-head">
        <div className="seg" role="tablist">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={on === t.key} className={cx(on === t.key && "on")} onClick={() => setOn(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {/* All stay mounted, so nothing typed is lost when switching. */}
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" className="panel-body" hidden={on !== t.key}>
          {t.body}
        </div>
      ))}
    </>
  );
}

/** Renders at the end of <body>, so blurred/sticky parents (like the top bar) can't trap fixed overlays. */
function Portal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(children, document.body) : null;
}

export function Modal({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <Portal>
      <div className={cx("scrim", open && "show")} onClick={onClose} />
      <div className={cx("modal", open && "show")} role="dialog" aria-modal="true" aria-hidden={!open}>
        {open && children}
      </div>
    </Portal>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  sub,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  sub?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <Portal>
      <div className={cx("scrim", open && "show")} onClick={onClose} />
      <aside className={cx("drawer", open && "show")} aria-hidden={!open} role="dialog">
        <div className="dw-head">
          <div className="min-w-0 flex-1">
            <div className="dw-title">{title}</div>
            {sub && <div className="dw-sub">{sub}</div>}
          </div>
          <Button variant="ghost" icon onClick={onClose} aria-label="Close">
            <X size={15} />
          </Button>
        </div>
        {children}
        {footer}
      </aside>
    </Portal>
  );
}
