"use client";

import { useEffect, useSyncExternalStore } from "react";

let current: number | null = null;
const listeners = new Set<() => void>();
const set = (id: number | null) => {
  current = id;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Put on any page about one client, so the sidebar can show whose work you're in. */
export function ActiveClient({ id }: { id: number }) {
  useEffect(() => {
    set(id);
    return () => set(null);
  }, [id]);
  return null;
}

export const useActiveClient = () => useSyncExternalStore(subscribe, () => current, () => null);
