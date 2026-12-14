import type { Song } from "@/domain/song";
import { getPlaybackView } from "@/remote/mirror";
import { pushNotice } from "@/lib/noticeBus";

export function showQueueAddition(song: Song, previousLength: number) {
  const view = getPlaybackView();
  // Never claim a remote command or a Jam proposal has been applied.
  if (view.passive || view.queueOrder.length <= previousLength) return;
  const count = view.queueOrder.length - view.queueIndex - 1;
  if (count < 1) return;
  pushNotice("native.player.queueAdded", { title: song.title, count }, {
    kind: "queue", artwork: song.compressed_artwork_media_id ?? song.artwork_media_id,
  });
}
