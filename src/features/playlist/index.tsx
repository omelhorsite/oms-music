/**
 * Playlist detail (FR-48, FR-50, FR-52, FR-53). Three flavors:
 *  - manual: row removal + revision-checked moves + delete;
 *  - synced (kept up to date from outside): read-only rows, "Synced"
 *    subtitle + last-synced meta, Copy + Delete only - NO edit affordance
 *    ever (the server rejects all of them including rename);
 *  - liked mirror: the charcoal heart artwork.
 *
 * FR-51 (artwork change) ships for manual playlists through
 * ChangePlaylistArtwork: the pick is center-cropped to a square and re-encoded
 * to JPEG under ~2 MB on the device before the multipart upload.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { isOfflineNow } from "@/contracts/offlineFallback";
import {
  useCopyPlaylist,
  useDeletePlaylist,
  usePlaylist,
} from "@/api/queries/playlists";
import { usePlaylistSongsInfinite, useRemovePlaylistSong } from "@/api/queries/playlistSongs";
import { useUser } from "@/api/queries/users";
import { avatarUrl } from "@/api/mediaUrl";
import { useSessionStore } from "@/auth/session";
import type { SongMenuItem } from "@/contracts/songMenu";
import { playlistArtworkSource } from "@/domain/artwork";
import { splitDuration, totalDuration } from "@/domain/format";
import { isApiError } from "@/domain/api";
import type { PlaylistId } from "@/domain/ids";
import { sourceName } from "./sourceName";
import {
  isLikedMirror,
  isMirrorPlaylist,
  isSystemPlaylist,
} from "@/domain/playlist";
import type { Song } from "@/domain/song";
import { useLocale, useT } from "@/i18n";
import { formatDate } from "@/lib/dates";
import { playlistRoute } from "@/lib/routes";
import { LIKED_ACCENT } from "@/theme/tokens";
import {
  artworkSourceUri,
  ConfirmDialog,
  ErrorState,
  LikedArtwork,
  type ActionBarMenuItem,
} from "@/ui";
import { ChangePlaylistArtwork, usePlaylistArtworkChange } from "./ChangePlaylistArtwork";
import { CollectionScreen } from "./CollectionScreen";
import { loadPlaylistSongs } from "./completePlaylist";
import { getOfflineCollectionsApi, useOfflineCollectionsVersion } from "./offlineCollections";
import { MoveFeedback, usePlaylistMoves } from "./usePlaylistMoves";

export default function PlaylistScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const playlistId = Number(params.id);
  if (!Number.isInteger(playlistId) || playlistId <= 0) {
    return <Redirect href="/playlists" />;
  }
  return <PlaylistBody key={playlistId} playlistId={playlistId as PlaylistId} />;
}

const PlaylistBody = ({ playlistId }: { playlistId: PlaylistId }) => {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Drag handles only on request (the ellipsis menu): always-on reorder made
  // every row wear a grip nobody was using.
  const [reorderMode, setReorderMode] = useState(false);

  const playlistQuery = usePlaylist(playlistId);
  // Mudar a capa vive no menu "⋯"; a capa só mostra o estado do envio.
  const artworkChange = usePlaylistArtworkChange(playlistId);
  const songsQuery = usePlaylistSongsInfinite(playlistId);
  const removeMutation = useRemovePlaylistSong();
  const deleteMutation = useDeletePlaylist();
  const copyMutation = useCopyPlaylist();

  const playlist = playlistQuery.data ?? null;
  const system = playlist ? isSystemPlaylist(playlist) : false;
  const likedMirror = playlist ? isLikedMirror(playlist) : false;
  // Uma playlist de fora só muda lá; para a mudar, uma cópia (fixa ou que
  // acompanha). O nome do serviço só aparece na web (sourceName).
  const mirror = playlist ? isMirrorPlaylist(playlist) : false;
  const provider = playlist ? sourceName(playlist) : null;
  const viaProvider = useCallback(
    (key: string, neutralKey: string): string =>
      provider
        ? t(`components.music.PlaylistView.${key}`, { provider })
        : t(`components.music.PlaylistView.${neutralKey}`),
    [provider, t],
  );

  /**
   * Linha do dono (ponto 16): quase sempre e o proprio (a sessao
   * ja tem o User carregado), mas uma playlist partilhada por outra conta
   * resolve o dono por /users/:id - ate la a linha simplesmente nao aparece.
   */
  const sessionUser = useSessionStore((s) => s.user);
  const ownerIsSelf = playlist != null && sessionUser?.id === playlist.user_id;
  const ownerQuery = useUser(playlist?.user_id ?? null, playlist != null && !ownerIsSelf);
  const ownerUser = ownerIsSelf ? sessionUser : (ownerQuery.data ?? null);
  const owner = ownerUser
    ? { name: ownerUser.name, avatarUri: avatarUrl(ownerUser.id) }
    : undefined;

  const rows = useMemo(() => songsQuery.data?.pages.flat() ?? [], [songsQuery.data]);
  const songs = useMemo(() => rows.map((r) => r.song), [rows]);

  useOfflineCollectionsVersion();
  const offline = getOfflineCollectionsApi();
  const pinned = offline?.isOfflineCollection(String(playlistId));
  const needsAll = pinned || offline?.getShowOnlyDownloaded();
  const { fetchNextPage, hasNextPage, isFetching, isError } = songsQuery;
  // Sem as páginas seguintes a vista filtrada pode estar vazia e nunca
  // atingir o fim do scroll. Uma descarga já ativa também precisa da lista.
  useEffect(() => {
    if (needsAll && hasNextPage && !isFetching && !isError) {
      void fetchNextPage({ cancelRefetch: false });
    }
  }, [needsAll, hasNextPage, isFetching, isError, fetchNextPage]);

  const loadAll = (isCurrent: () => boolean) => {
    const { user, session } = useSessionStore.getState();
    const account = user?.id ?? session?.user_id;
    return loadPlaylistSongs(
      playlistId,
      songsQuery,
      () => fetchNextPage({ cancelRefetch: false, throwOnError: true }),
      () => {
        const state = useSessionStore.getState();
        return isCurrent() && state.status === "authed" && account === (state.user?.id ?? state.session?.user_id);
      },
    );
  };

  // Persist the identity only with a full, online count. Offline rows can
  // be a subset while the rest is waiting for Wi-Fi.
  const expectedCount = useMemo(() => {
    if (pinned && !hasNextPage && rows.some((row) => row.id <= 0)) {
      return offline?.collectionSize?.(String(playlistId));
    }
  }, [pinned, hasNextPage, rows, offline, playlistId]);
  useEffect(() => {
    if (!playlist || !pinned || !songsQuery.data || hasNextPage || rows.some((r) => r.id <= 0)) return;
    offline?.rememberPlaylist?.(playlist, rows.length);
  }, [playlist, pinned, songsQuery.data, hasNextPage, rows, offline]);

  const meta = useMemo(() => {
    const parts: string[] = [];
    // The pages are infinite (100 a pop) and the playlist payload carries no
    // song_count, so before the last page lands the loaded slice UNDERSELLS
    // the playlist - the hero used to claim "100 músicas" for a 176-song
    // playlist. Until everything is in, the count is announced as a floor
    // and the duration (only computable from loaded rows) stays quiet.
    if (!songsQuery.isLoading) {
      const count = songs.length;
      if (songsQuery.hasNextPage) {
        parts.push(t("native.desktop.moreThanSongs", { count }));
      } else {
        parts.push(
          `${count} ${t(
            count === 1
              ? "components.music.PlaylistView.song"
              : "components.music.PlaylistView.songs",
          )}`,
        );
        const { hours, minutes } = splitDuration(totalDuration(songs));
        parts.push(hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`);
      }
    }
    if (system && playlist?.synced_at) {
      parts.push(
        t("native.desktop.syncedOn", {
          date: formatDate(playlist.synced_at, locale),
        }),
      );
    }
    if (mirror) parts.push(viaProvider("onlyChangesThere", "onlyChangesAtSource"));
    return parts.join(" • ");
  }, [songs, songsQuery.isLoading, songsQuery.hasNextPage, system, mirror, viaProvider, playlist, t, locale]);

  // Filtered display indices are not positions in the full playlist.
  const rowFor = useCallback(
    (song: Song, index: number) => rows[index]?.song_id === song.id
      ? rows[index]
      : rows.find((row) => row.song_id === song.id),
    [rows],
  );
  const addedAtFor = useCallback(
    (song: Song, index: number) => rowFor(song, index)?.created_at,
    [rowFor],
  );

  // FR-50: row removal by JOIN-ROW id, optimistic in the mutation itself.
  const extraActionsFor = useCallback(
    (song: Song, index: number): SongMenuItem[] | undefined => {
      if (system || !ownerIsSelf) return undefined;
      const row = rowFor(song, index);
      // A row still on its way to the server has no join id to remove yet.
      if (!row || row.id <= 0) return undefined;
      return [
        {
          id: "removeFromPlaylist",
          labelKey: "components.music.PlaylistView.removeFromPlaylist",
          icon: "trash",
          destructive: true,
          onPress: () =>
            removeMutation.mutate({
              joinRowId: row.id,
              playlistId,
              songId: song.id,
            }),
        },
      ];
    },
    [system, ownerIsSelf, rowFor, removeMutation, playlistId],
  );

  const { writer, notice } = usePlaylistMoves(playlistId);
  const canReorder = ownerIsSelf && !system && !offline?.getShowOnlyDownloaded() &&
    !isOfflineNow() && songs.length > 1 && rows.every(row => row.id > 0);
  const handleReorder = useCallback((from: number, to: number) => {
    if (canReorder && !isOfflineNow()) void writer.move(from, to, songs.map(s => s.id));
  }, [canReorder, writer, songs]);

  const menuItems = useMemo<ActionBarMenuItem[]>(() => {
    const items: ActionBarMenuItem[] = [];
    if (canReorder) {
      items.push({
        id: "reorder",
        label: t(reorderMode ? "native.playlist.reorderDone" : "native.playlist.reorder"),
        icon: reorderMode ? "check" : "grip-vertical",
        onPress: () => setReorderMode((v) => !v),
      });
    }
    if (ownerIsSelf && !system && !likedMirror) {
      items.push({
        id: "artwork",
        label: t("components.music.ChangePlaylistArtwork.changeArtwork"),
        icon: "disc",
        disabled: artworkChange.busy,
        onPress: artworkChange.pick,
      });
    }
    const openCopy = { onSuccess: (copy: { id: PlaylistId }) => router.replace(playlistRoute(copy.id)) };
    if (mirror) {
      items.push({
        id: "copy",
        label: t("components.music.PlaylistView.copyFixed"),
        icon: "library",
        disabled: copyMutation.isPending,
        onPress: () => copyMutation.mutate({ id: playlistId, follow: false }, openCopy),
      });
      items.push({
        id: "copyFollow",
        label: viaProvider("copyFollow", "copyFollowSource"),
        icon: "library",
        disabled: copyMutation.isPending,
        onPress: () => copyMutation.mutate({ id: playlistId, follow: true }, openCopy),
      });
    } else if (system) {
      items.push({
        id: "copy",
        label: t("components.music.PlaylistView.copyToEditable"),
        icon: "library",
        disabled: copyMutation.isPending,
        onPress: () => copyMutation.mutate(playlistId, openCopy),
      });
    }
    if (ownerIsSelf) items.push({
      id: "delete",
      label: t("components.music.PlaylistView.deletePlaylist"),
      icon: "trash",
      destructive: true,
      onPress: () => setConfirmDelete(true),
    });
    return items;
  }, [ownerIsSelf, system, mirror, viaProvider, likedMirror, artworkChange, copyMutation, playlistId, router, t, canReorder, reorderMode]);

  // Deleted elsewhere: back to the list instead of an error with a retry that
  // can never work.
  if (playlistQuery.isError && isApiError(playlistQuery.error) && playlistQuery.error.status === 404) {
    return <Redirect href="/playlists" />;
  }
  if (playlistQuery.isError) {
    return (
      <ErrorState
        text={t("components.music.PlaylistView.errorLoadingPlaylist")}
        onRetry={() => void playlistQuery.refetch()}
      />
    );
  }

  return (
    <>
      <CollectionScreen
        kind="playlist"
        title={playlist?.name ?? ""}
        subtitle={
          mirror && provider
            ? t("components.music.PlaylistView.fromProvider", { provider })
            : system
              ? t("components.music.PlaylistView.synced")
              : playlist?.follows_upstream
                ? viaProvider("followsProvider", "followsSource")
                : t("components.music.PlaylistView.playlistLabel")
        }
        meta={playlist ? meta : undefined}
        owner={owner}
        image={playlist && !likedMirror && (system || !ownerIsSelf) ? playlistArtworkSource(playlist) : undefined}
        artworkSlot={
          likedMirror
            ? (size) => <LikedArtwork size={size} />
            : playlist && !system && ownerIsSelf
              ? // Manual playlists only: system playlists never get an editing
                // affordance (FR-53) - the server rejects the upload anyway.
                (size) => (
                  <ChangePlaylistArtwork
                    source={playlistArtworkSource(playlist)}
                    size={size}
                    change={artworkChange}
                  />
                )
              : undefined
        }
        accentColor={likedMirror ? LIKED_ACCENT : undefined}
        accentKey={likedMirror ? undefined : `playlist:${playlistId}`}
        // The editable artwork slot hides the real image from the hero, so
        // the accent extraction gets the cover URI explicitly.
        extractionUri={
          playlist && !likedMirror && !system
            ? artworkSourceUri(playlistArtworkSource(playlist))
            : undefined
        }
        songs={songs}
        isLoading={playlistQuery.isLoading || songsQuery.isLoading}
        isError={songsQuery.isError}
        errorText={t("components.music.PlaylistView.errorLoadingSongs")}
        emptyText={t("components.music.PlaylistView.noSongsInPlaylist")}
        onRetry={() => void songsQuery.refetch()}
        addedAtFor={addedAtFor}
        surface="playlist"
        extraActionsFor={system ? undefined : extraActionsFor}
        // Segurar na capa arrasta sempre; as pegas só no modo Reordenar.
        onReorder={canReorder ? handleReorder : undefined}
        showReorderGrips={reorderMode}
        menuItems={menuItems}
        collectionKey={String(playlistId)}
        recentEntry={
          playlist
            ? {
                kind: "playlist",
                key: String(playlistId),
                title: playlist.name,
                artworkNodeId: playlist.artwork_media_id ?? null,
                heart: likedMirror,
              }
            : undefined
        }
        hasMore={songsQuery.hasNextPage}
        shufflePlaylistId={ownerIsSelf && rows.every(row => row.id > 0) ? playlistId : undefined}
        loadAllSongs={hasNextPage ? loadAll : undefined}
        expectedDownloadCount={expectedCount}
        isLoadingMore={songsQuery.isFetchingNextPage}
        onLoadMore={() => void fetchNextPage({ cancelRefetch: false })}
      />
      {notice && (
        <MoveFeedback notice={notice} onUndo={canReorder && writer.canUndo() ? writer.undo : undefined} />
      )}
      <ConfirmDialog
        visible={confirmDelete}
        title={t("components.music.PlaylistView.deletePlaylist")}
        message={t("components.music.PlaylistView.areYouSureDeletePlaylist")}
        confirmLabel={t("components.music.PlaylistView.deletePlaylist")}
        destructive
        pending={deleteMutation.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() =>
          deleteMutation.mutate(playlistId, {
            onSuccess: () => {
              setConfirmDelete(false);
              router.replace("/playlists");
            },
            onError: () => setConfirmDelete(false),
          })
        }
      />
    </>
  );
};
