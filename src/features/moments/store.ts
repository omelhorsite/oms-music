import { useSyncExternalStore } from "react";
import { kvGet, kvGetJson, kvSet } from "@/db/kv";
import { accountKey, onAccountChange } from "@/lib/accountScope";
import { isMoment, momentKey, type Moment } from "./model";

const key = "oms-music.moments.v1";
let cache: Moment[] | undefined;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}
onAccountChange(() => {
  cache = undefined;
  notify();
});

export function getMoments() {
  if (!cache) {
    const scope = accountKey(key);
    const value = scope && kvGetJson<Moment[]>(scope);
    cache = Array.isArray(value) ? value.filter(isMoment) : [];
  }
  return cache;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const useMoments = () => useSyncExternalStore(subscribe, getMoments, getMoments);

export function updateMoment(owner: string, m: Moment, remove = false): boolean {
  const scope = accountKey(key);
  if (scope !== key + "." + encodeURIComponent(owner) || !isMoment(m)) return false;
  const id = momentKey(m);
  const next = getMoments().filter((entry) => momentKey(entry) !== id);
  if (!remove) next.unshift(m);
  const serialized = JSON.stringify(next);
  kvSet(scope, serialized);
  if (kvGet(scope) !== serialized) return false;
  cache = next;
  notify();
  return true;
}
