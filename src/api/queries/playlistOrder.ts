import { isApiError } from "@/domain/api";
import type { PlaylistId } from "@/domain/ids";
import type { Song } from "@/domain/song";
import { oms } from "../oms";

export interface PlaylistOrder {
  revision: string;
  song_ids: number[];
}

export interface PlaylistMove {
  revision: string;
  song_id: number;
  before_song_id: number | null;
}

export async function playlistOrder(id: PlaylistId): Promise<PlaylistOrder | null> {
  try {
    const order = await oms().http.get<PlaylistOrder>(`/playlists/${id}/order`, { retry: false });
    if (!order?.revision || typeof order.revision !== "string" ||
      !Array.isArray(order.song_ids) || !order.song_ids.every(n => Number.isSafeInteger(n) && n > 0) ||
      new Set(order.song_ids).size !== order.song_ids.length) throw new Error("Invalid playlist order");
    return order;
  } catch (error) {
    // Older servers only understand a full permutation. Never retry a failed
    // write via that endpoint, especially after a conflict or timeout.
    if (isApiError(error) && [404, 405, 501].includes(error.status)) return null;
    throw error;
  }
}

export const movePlaylistSong = (id: PlaylistId, body: PlaylistMove) =>
  oms().http.patch<{ revision: string }>(`/playlists/${id}/move`, body, { retry: false });

export const legacyReorder = (id: PlaylistId, ids: number[]) =>
  oms().music.playlists.reorder(id, ids);

export const songsByIds = async (ids: number[]): Promise<Song[]> =>
  (await oms().music.songs.list({ ids, page: 1, pageSize: ids.length, order: null }, { retry: false })).items as Song[];
