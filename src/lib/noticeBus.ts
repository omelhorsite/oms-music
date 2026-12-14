/**
 * The store behind the floating notices (boot/notices.tsx renders it). Apart
 * from the surface so any feature can speak without importing the boot layer.
 */
import type { IcuParams } from "@/i18n/icu";

import type { FsNodeId } from "@/domain/ids";
import { onAccountChange } from "./accountScope";

type Action = { kind: "song"; id: number } | { kind: "queue"; artwork: FsNodeId | null };

export interface Notice {
  action?: Action;
  id: number;
  key: string;
  params?: IcuParams;
}

const MAX_VISIBLE = 3;
let nextId = 1;
let notices: Notice[] = [];
const listeners = new Set<() => void>();

const emit = (): void => {
  for (const cb of listeners) cb();
};

onAccountChange(() => {
  notices = [];
  emit();
});

export const subscribeNotices = (cb: () => void): (() => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const getNotices = (): Notice[] => notices;

/** Adds a notice; identical consecutive keys collapse into the newest one. */
export const pushNotice = (key: string, params?: IcuParams, action?: Action): void => {
  const withoutDuplicate = notices.filter((n) => n.key !== key);
  const notice: Notice = { id: nextId, key, params, ...(action && { action }) };
  nextId += 1;
  notices = [...withoutDuplicate, notice].slice(-MAX_VISIBLE);
  emit();
};

export const dismissNotice = (id: number): void => {
  const next = notices.filter((n) => n.id !== id);
  if (next.length === notices.length) return;
  notices = next;
  emit();
};
