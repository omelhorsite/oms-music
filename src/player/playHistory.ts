import { Platform } from "react-native";
import { isDesktopShell } from "@/desktop/tauri";
import { uuid } from "expo-modules-core";
import { oms } from "@/api/oms";
import { queryClient } from "@/api/queryClient";
import { isAuthReady, subscribeAuthReady } from "@/auth/guard";
import { useSessionStore } from "@/auth/session";
import { kvGetJson, kvSetJson } from "@/db/kv";
import type { SongId } from "@/domain/ids";
import { isOnline, subscribeOnlineState } from "@/downloads/offlineLibrary";
import { createPlayOutbox, type PendingPlay } from "./playOutbox";

const owner = () => {
  const s = useSessionStore.getState();
  return s.status === "authed" ? s.user?.id ?? s.session?.user_id ?? null : null;
};
const active = () => isAuthReady() && isOnline() && !useSessionStore.getState().verifying ? owner() : null;
const key = (id: string) => "oms-music.plays.v1." + id;
const outbox = createPlayOutbox({
  read: (id) => {
    const rows = kvGetJson<PendingPlay[]>(key(id));
    return Array.isArray(rows) ? rows.filter((row) => typeof row?.event_id === "string" && !!row.event_id) : [];
  },
  write: (id, rows) => kvSetJson(key(id), rows),
}, active, async (id, events) => {
  const response = await oms().http.post<{ events: { event_id: string; status: "created" | "deduped" | "invalid" | "not_found" }[] }>(
    "/play_events/batch", { user_id: id, sent_at: new Date().toISOString(), events }, { retry: false },
  );
  if (active() === id) {
    void queryClient.invalidateQueries({ queryKey: ["playEvents"], refetchType: "none" });
  }
  return response;
});

let retry: ReturnType<typeof setTimeout> | undefined;
let backoff = 5000;
function flush() {
  clearTimeout(retry);
  void outbox.flush().then(() => { backoff = 5000; }).catch(() => {
    clearTimeout(retry);
    if (!active()) return;
    retry = setTimeout(flush, backoff);
    backoff = Math.min(300000, backoff * 2);
  });
}

export function registerPlayHistory() {
  useSessionStore.subscribe(flush);
  subscribeAuthReady(flush);
  subscribeOnlineState(flush);
  flush();
}

export function rememberPlay(song_id: SongId) {
  const id = owner();
  if (!id) return;
  outbox.add(id, {
    song_id,
    event_id: uuid.v4(),
    played_at: new Date().toISOString(),
    source: isDesktopShell() ? "oms-desktop" : Platform.OS === "ios" ? "oms-ios" : Platform.OS === "android" ? "oms-android" : "web",
  });
  flush();
}
