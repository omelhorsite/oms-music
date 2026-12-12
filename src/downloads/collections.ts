/**
 * Offline collections (FR-87). A collection is a client-side key -
 * `'<playlistId>'` for playlists, `albumKey(artistSlug, album)` for albums -
 * persisted in the frozen `offline_collections` table. Enabling downloads
 * every song sequentially (the manager's dedup makes a re-toggle resume a
 * partial sync); disabling removes them again.
 *
 * ActionBar semantics are keep-synced, not one-shot: `useOfflineCollectionSync`
 * runs on every collection query success, so songs added to an offline
 * playlist download themselves the next time the screen loads.
 *
 * Removal uses the per-account SQLite membership, including collections
 * the user has not opened in this session.
 */
import { useEffect } from "react";
import {
  addOfflineCollection,
  currentUserId,
  downloadSong,
  forgetCollectionMembership,
  getStatusFor,
  isOfflineCollectionKey,
  isStarted,
  isWifiRefusedError,
  normalizeSongKey,
  probeWifiGate,
  rememberCollectionMembership,
  removeDownload,
  removeOfflineCollection,
  unsharedCollectionSongs,
  forgetOfflinePlaylist,
} from "./manager";
import { NOTICE_KEYS, notifyDownloadNotice } from "./notices";
import { isOffline } from "./offlineLibrary";
import { isStorageCapError } from "./storageCap";
import type { Song } from "@/domain/song";

const waiting = new Map<string, readonly Song[]>();
const listeners = new Set<() => void>();

const notify = (): void => {
  for (const cb of listeners) cb();
};

/** Coarse channel for the collection set (WP6's ActionBar toggle). */
export const subscribeCollections = (cb: () => void): (() => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const isOfflineCollection = (key: string): boolean => isOfflineCollectionKey(key);

export const waitingForWifi = (key: string): boolean => waiting.has(key);

export const resetCollectionSession = (): void => {
  waiting.clear();
  syncing.clear();
  notify();
};

export const resumeWaitingCollections = (): void => {
  for (const [key, songs] of waiting) void syncOfflineCollection(key, songs);
};

/**
 * Sequential enqueue. Stops on a WiFi refusal (the gate is global, so the
 * next song would refuse too) and reports it once through the notice channel.
 */
export const downloadSongsSequentially = async (
  songs: readonly Song[],
  key?: string,
  silent = false,
): Promise<void> => {
  const account = currentUserId();
  const current = () => currentUserId() === account && (key === undefined || isOfflineCollectionKey(key));
  // ONE gate probe for the whole batch: per-song NetInfo round-trips were
  // hundreds of native calls per pass (freeze report 2026-08-14).
  try {
    await probeWifiGate();
  } catch (error) {
    if (isWifiRefusedError(error)) {
      if (!current()) return;
      if (key !== undefined) {
        waiting.set(key, songs);
        notify();
      }
      if (!silent) notifyDownloadNotice(NOTICE_KEYS.wifiRefused);
      return;
    }
  }
  if (!current()) return;
  if (key !== undefined && waiting.delete(key)) notify();
  for (const song of songs) {
    if (!current()) return;
    if (song.jam_song) continue;
    // `getStatusFor` (pinned songs only), NOT the raw mixed status - the same
    // rule the desktop fork already follows. The rows a collection screen
    // shows are exactly what the play cache and the viewport prefetch have
    // already landed as ORPHAN files, so the raw check skipped them: never
    // pinned, no badge, absent from the offline library, while the songs
    // further down (never prefetched) did download (owner report
    // 2026-11-09). Pinning an already-done file costs one row write.
    if (getStatusFor(song.id) === "done") continue;
    try {
      await downloadSong(song, { skipWifiGate: true });
    } catch (error) {
      // O cap (FR-94) é global como o gate de WiFi: a próxima música ia
      // recusar igual, portanto um aviso e fim de loop, nunca N avisos.
      if (isStorageCapError(error)) {
        if (!silent) notifyDownloadNotice(NOTICE_KEYS.storageCapRefused);
        return;
      }
      if (!silent) notifyDownloadNotice(NOTICE_KEYS.enqueueFailed);
    }
  }
};

/** Keep-synced toggle: on = download everything and follow additions. */
export const toggleOfflineCollection = async (
  key: string,
  songs: readonly Song[],
): Promise<void> => {
  if (!isStarted()) return;
  const turningOn = !isOfflineCollectionKey(key);
  const account = currentUserId();

  if (turningOn) {
    addOfflineCollection(key);
    rememberCollectionMembership(key, songs.map((s) => normalizeSongKey(s.id)));
    notify();
    await downloadSongsSequentially(songs, key);
    notify();
    return;
  }

  const removable = unsharedCollectionSongs(key);
  waiting.delete(key);
  removeOfflineCollection(key);
  forgetCollectionMembership(key);
  if (/^\d+$/.test(key)) forgetOfflinePlaylist(Number(key));
  notify();
  for (const songKey of removable) {
    if (account !== currentUserId() || isOfflineCollectionKey(key)) break;
    await removeDownload(songKey);
  }
  notify();
};

const syncing = new Set<string>();

/**
 * Keep-synced pass (FR-87): remembers the collection's members and, when the
 * collection is marked offline, enqueues whatever is not downloaded yet.
 * Silent by design (it runs off query successes, not off a user gesture) and
 * idempotent through the manager's dedup. One pass per key at a time.
 */
export const syncOfflineCollection = async (
  key: string,
  songs: readonly Song[],
): Promise<void> => {
  if (!isOfflineCollectionKey(key) || isOffline()) return;
  if (rememberCollectionMembership(key, songs.map((s) => normalizeSongKey(s.id)))) notify();
  if (syncing.has(key)) return;
  syncing.add(key);
  try {
    await downloadSongsSequentially(songs, key, true);
  } finally {
    syncing.delete(key);
  }
};

/**
 * Screen-level entry point for the same pass. Collection screens that already
 * hold their song list can call this instead of relying on the query-cache
 * watcher in downloads/autoSync.ts.
 */
export const useOfflineCollectionSync = (
  key: string | null | undefined,
  songs: readonly Song[] | undefined,
): void => {
  // The song array identity changes on every refetch; the id signature is
  // what actually matters for "did the collection gain songs".
  const signature = songs ? songs.map((s) => s.id).join(",") : "";
  useEffect(() => {
    if (!key || !songs || songs.length === 0) return;
    void syncOfflineCollection(key, songs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, signature]);
};
