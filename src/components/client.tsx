"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { copyText } from "@/lib/copy";
import { createPortal, useFormStatus } from "react-dom";
import { Check, ChevronDown, Copy, X } from "lucide-react";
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

/** Collapsible section, same pattern as the DM Bot post drawer. */
export function Section({
  title,
  aside,
  asideTone,
  defaultOpen = true,
  children,
  id,
}: {
  title: ReactNode;
  aside?: ReactNode;
  asideTone?: "ok" | "warn";
  defaultOpen?: boolean;
  children: ReactNode;
  id?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={cx("sec", !open && "closed")} id={id}>
      <button type="button" className="sec-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <ChevronDown size={14} className="chev" />
        {title}
        {aside !== undefined && <span className={cx("aside", asideTone)}>{aside}</span>}
      </button>
      <div className="sec-body">{children}</div>
    </div>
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
