/**
 * O mini-leitor (FR-16): um cartão neutro com a capa (44), título e
 * artistas, o botão de aparelhos, play/pausa e fila ou seguinte, e a barra fina do progresso no
 * rebordo de baixo. Tocar abre o leitor.
 *
 * No nativo também se arrasta (MiniPlayerSwipe): para o lado muda de música,
 * para cima abre o leitor, sempre com um toque háptico. A web não leva gestos.
 *
 * `attachedTop`: a linha "A tocar em X" (DevicePicker) está colada por cima,
 * por isso os cantos de cima ficam direitos e os dois leem-se como uma peça.
 *
 * Lê só a projecção da reprodução (usePillPlayerState) e o contrato do
 * transporte; o progresso vive numa folha à parte (usePillProgress), para a
 * pílula não se redesenhar 4 vezes por segundo.
 */
import React from "react";
import { Animated, Platform, Pressable, Text, useWindowDimensions, View } from "react-native";
import { MusicSignal } from "@/ui/MusicSignal";
import { useLikedIds, useToggleLike } from "@/api/queries/likedSongs";
import { setPlayerMode } from "@/features/player/mode";
import { useBeatPulse } from "@/features/viz/beatPulse";
import { useArtworkTint } from "@/theme/useArtworkTint";
import { artworkSourceUri } from "@/ui";
import { Icon } from "@/ui/icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { getTransport } from "@/contracts/transport";
import { cardPressRole } from "@/ui/a11y";
import { songArtworkSource } from "@/domain/artwork";
import { formatArtists } from "@/domain/format";
import { isDjClip } from "@/domain/song";
import { DjNowArtwork } from "@/features/dj/DjArtwork";
import { imageUrl } from "@/api/mediaUrl";
import { haptics } from "@/lib/haptics";
import { PLACEHOLDER_ARTWORK } from "@/theme/placeholder";
import { useTheme } from "@/theme/provider";
import { ACCENT, SCRIM_BASE } from "@/theme/tokens";
import { useT } from "@/i18n";
import { getShellSlots, useShellSlotsVersion } from "./slots";
import { usePillPlayerState, usePillProgress } from "./usePillPlayerState";
import { OVERLAY_PILL_HEIGHT } from "./metrics";
import { PauseGlyph, PlayGlyph } from "./glyphs";
import { MiniPlayerSwipe } from "./MiniPlayerSwipe";
import { openPlayerSheet } from "@/features/player/sheet/sheetStore";
import { hasOptimisticPlay, togglePlaybackOptimistic, useShownPlaying } from "@/features/player/optimisticPlay";
import type { MiniSwipe } from "./miniSwipeMath";

const ART = 44;

export const MiniPlayer = ({ attachedTop = false }: { attachedTop?: boolean }) => {
  const { song, buffering } = usePillPlayerState();
  const playing = useShownPlaying();
  useShellSlotsVersion();
  const { tokens, scheme } = useTheme();
  const { width } = useWindowDimensions();
  const likes = useLikedIds(!!song);
  const toggleLike = useToggleLike();
  const t = useT();
  const router = useRouter();
  const pulse = useBeatPulse(true);
  const glow = useArtworkTint(song ? String(song.id) : null, song ? artworkSourceUri(songArtworkSource(song)) : null);

  if (!song) return null;

  const liked = likes.data?.includes(song.id) ?? false;
  const artwork = songArtworkSource(song);
  const artworkSource =
    artwork.kind === "node"
      ? { uri: imageUrl(artwork.nodeId) }
      : artwork.kind === "external"
        ? { uri: artwork.url }
        : PLACEHOLDER_ARTWORK;

  const CastButton = getShellSlots().castButton;
  const artistsLine = formatArtists(song);
  // No iPhone o leitor abre como página, com navegação nativa.
  const openPlayer = () => {
    haptics.tap();
    if (Platform.OS === "ios") setPlayerMode("artwork");
    if (!openPlayerSheet()) router.push("/(player)/now-playing");
  };

  const onSwipe = (swipe: Exclude<MiniSwipe, null>) => {
    if (swipe === "open") return openPlayer();
    haptics.tap();
    if (swipe === "next") getTransport().next();
    else getTransport().previous();
  };

  const radius = Platform.OS === "ios" ? 24 : 15;

  return (
    <MiniPlayerSwipe onSwipe={onSwipe}>
      {/* O brilho nas batidas, na cor da capa (a camada que reage à música). */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: -3,
          left: -3,
          right: -3,
          bottom: -3,
          borderRadius: radius + 3,
          borderWidth: 2,
          borderColor: glow.ink,
          shadowColor: glow.ink,
          shadowOpacity: 0.8,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 0 },
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0, 0.7] }),
        }}
      />
      <Pressable
        accessibilityRole={cardPressRole}
        accessibilityLabel={t("components.music.BottomBar.openPlayer")}
        onPress={openPlayer}
        style={({ pressed }) => ({
          height: OVERLAY_PILL_HEIGHT,
          borderRadius: radius,
          borderTopLeftRadius: attachedTop ? 0 : radius,
          borderTopRightRadius: attachedTop ? 0 : radius,
          overflow: "hidden",
          backgroundColor: pressed ? tokens.secondary : tokens.card,
          borderWidth: 1,
          borderColor: tokens.border,
          flexDirection: "row",
          alignItems: "center",
          paddingLeft: 10,
          paddingRight: 6,
          shadowColor: SCRIM_BASE,
          shadowOpacity: 0.35,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        })}
      >
        {/* Uma intervenção do DJ não tem capa: tem a dele, a dançar enquanto
            ele fala (features/dj). */}
        {isDjClip(song) ? (
          <DjNowArtwork size={ART} />
        ) : (
          <Image
            alt=""
            source={artworkSource}
            placeholder={PLACEHOLDER_ARTWORK}
            recyclingKey={String(song.id)}
            transition={160}
            style={{ width: ART, height: ART, borderRadius: 11, backgroundColor: tokens.muted }}
            contentFit="cover"
          />
        )}
        <View style={{ flex: 1, minWidth: 0, marginHorizontal: 12 }}>
          <Text
            numberOfLines={1}
            style={{ color: tokens.foreground, fontSize: 15, fontWeight: "600" }}
          >
            {song.title}
          </Text>
          {artistsLine ? (
            <Text
              numberOfLines={1}
              style={{ color: tokens.mutedForeground, fontSize: 13, marginTop: 1 }}
            >
              {artistsLine}
            </Text>
          ) : null}
        </View>
        {width >= 320 ? <MusicSignal playing={playing} size={width < 350 ? 22 : 28} /> : null}
        {Platform.OS === "ios" ? (
          width >= 365 && !song.jam_song && !isDjClip(song) ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t(liked ? "components.music.BottomBar.unlike" : "components.music.BottomBar.like")}
              disabled={toggleLike.isPending} onPress={(event) => {
                event.stopPropagation();
                haptics.select();
                toggleLike.mutate({ songId: song.id, liked });
              }}
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
              <Icon name="heart" size={20} color={liked ? ACCENT[scheme].ink : tokens.foreground} filled={liked} />
            </Pressable>
          ) : null
        ) : CastButton ? <CastButton /> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            playing ? t("components.music.BottomBar.pause") : t("components.music.BottomBar.play")
          }
          onPress={(event) => {
            event.stopPropagation();
            haptics.tap();
            togglePlaybackOptimistic();
          }}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
            transform: [{ scale: pressed ? 0.92 : 1 }],
          })}
        >
          {buffering && !hasOptimisticPlay() ? (
            <MusicSignal size={24} working />
          ) : playing ? (
            <PauseGlyph color={tokens.foreground} size={16} />
          ) : (
            <PlayGlyph color={tokens.foreground} size={16} />
          )}
        </Pressable>
        {/* No iPhone, a fila fica a um toque e o gesto lateral muda de faixa. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(Platform.OS === "ios" ? "components.music.BottomBar.queue" : "components.music.BottomBar.next")}
          onPress={(event) => {
            event.stopPropagation();
            haptics.tap();
            if (Platform.OS === "ios") router.push("/(player)/queue");
            else getTransport().next();
          }}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
            transform: [{ scale: pressed ? 0.92 : 1 }],
          })}
        >
          <Icon name={Platform.OS === "ios" ? "list-music" : "skip-forward"} size={20} color={tokens.foreground} filled={Platform.OS !== "ios"} />
        </Pressable>
        <MiniProgress track={tokens.border} fill={ACCENT[scheme].ink} />
      </Pressable>
    </MiniPlayerSwipe>
  );
};

const MiniProgress = ({ track, fill }: { track: string; fill: string }) => {
  const progress = usePillProgress();
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", left: 10, right: 10, bottom: 0, height: 2, backgroundColor: track }}
    >
      <View style={{ width: `${progress * 100}%`, height: 2, backgroundColor: fill }} />
    </View>
  );
};
