import React from "react";
import { Animated, StyleSheet, View } from "react-native";
import { Icon } from "@/ui/icons";
import { useTween } from "@/ui/motion";

/** Segue a intenção do toque, incluindo uma inversão antes de a animação terminar. */
export function PlaybackGlyph({ playing, size, color }: { playing: boolean; size: number; color: string }) {
  const phase = useTween(playing ? 1 : 0, { duration: 170 });
  const visibility = (pause: boolean) => {
    return {
      opacity: phase.interpolate({ inputRange: [0, 1], outputRange: pause ? [0, 1] : [1, 0] }),
      transform: [
        { scale: phase.interpolate({ inputRange: [0, 1], outputRange: pause ? [0.55, 1] : [1, 0.55] }) },
        { rotate: phase.interpolate({ inputRange: [0, 1], outputRange: pause ? ["-12deg", "0deg"] : ["0deg", "12deg"] }) },
      ],
    };
  };
  return (
    <View pointerEvents="none" style={{ width: size, height: size }}>
      <Animated.View style={[StyleSheet.absoluteFill, visibility(false)]}>
        <Icon name="play" color={color} size={size} filled />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, visibility(true)]}>
        <Icon name="pause" color={color} size={size} filled />
      </Animated.View>
    </View>
  );
}
