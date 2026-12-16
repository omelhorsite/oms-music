/** A regular navigation stack page, with the system's interactive edge swipe. */
import React from "react";
import { Pressable, View } from "react-native";
import { usePreventZoomTransitionDismissal, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PlayerChrome } from "@/features/player";
import { ImmersiveBackdrop } from "@/features/player/immersive";
import { usePlayerModeStore } from "@/features/player/mode";
import { useT } from "@/i18n";
import { usePlaybackView } from "@/remote/mirror";
import { useTheme } from "@/theme/provider";
import { Icon } from "@/ui";
import { PlayerStage } from "./PlayerStage";

export const NowPlayingScreen = () => {
  const router = useRouter();
  const t = useT();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const song = usePlaybackView((v) => v.song);
  const mode = usePlayerModeStore((s) => s.mode);
  // Only the header and artwork dismiss. Never steal the scrub, lyric
  // scroll or queue reorder gestures from the controls below them.
  const [stageBottom, setStageBottom] = React.useState(0);
  usePreventZoomTransitionDismissal({
    unstable_dismissalBoundsRect: { maxY: mode === "artwork" && stageBottom ? stageBottom : insets.top + 44 },
  });
  return (
    <View style={{ flex: 1, backgroundColor: tokens.background }}>
      <ImmersiveBackdrop song={song} dense={mode !== "artwork"} />
      <View style={{ flex: 1, width: "100%", maxWidth: 640, alignSelf: "center", paddingTop: insets.top, paddingBottom: Math.max(12, insets.bottom) }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("components.music.TopBar.goBack")}
          onPress={() => router.canGoBack() ? router.back() : router.replace("/home")}
          style={{ marginLeft: 10, width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Icon name="chevron-left" color={tokens.foreground} size={24} />
        </Pressable>
        <View style={{ flex: 1, minHeight: 0 }} onLayout={({ nativeEvent: { layout } }) => setStageBottom(layout.y + layout.height)}>
          <PlayerStage mode={mode} song={song} />
        </View>
        <View style={{ paddingHorizontal: 20 }}>
          <PlayerChrome />
        </View>
      </View>
    </View>
  );
};
