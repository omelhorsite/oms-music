import React, { useEffect, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet } from "react-native";
import { useT } from "@/i18n";
import { useTheme } from "@/theme/provider";
import { ACCENT } from "@/theme/tokens";
import { Icon } from "@/ui/icons";
import { useReducedMotion } from "@/ui/motion";

/** Only a deliberate tap triggers the pulse. Loading likes or changing tracks
 * must never look like the user has just saved a song. */
export function LikeButton({ liked, onPress, size, compact = false, disabled = false }: {
  liked: boolean;
  onPress: () => void;
  size: number;
  compact?: boolean;
  disabled?: boolean;
}) {
  const t = useT();
  const { tokens, scheme } = useTheme();
  const reduce = useReducedMotion();
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduce) pulse.setValue(1);
    return () => pulse.stopAnimation();
  }, [pulse, reduce]);
  const ink = ACCENT[scheme].ink;
  const scale = pulse.interpolate({
    inputRange: [0, 0.17, 0.44, 0.72, 1],
    outputRange: [1, 0.78, 1.34, 0.94, 1],
  });
  // A máscara sobe e oscila. A transformação inversa no interior mantém
  // o coração cheio alinhado com o contorno até à última imagem.
  const level = pulse.interpolate({
    inputRange: [0, 0.1, 0.46, 0.8, 1],
    outputRange: [size, size, size * 0.42, size * 0.1, 0],
  });
  const wave = (direction: number) => pulse.interpolate({
    inputRange: [0, 0.2, 0.48, 0.75, 1],
    outputRange: [0, -13, 10, -5, 0].map((degrees) => `${degrees * direction}deg`),
  });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(liked ? "components.music.BottomBar.unlike" : "components.music.BottomBar.like")}
      accessibilityState={{ selected: liked, disabled }}
      disabled={disabled}
      style={({ pressed }) => ({
        width: compact ? 36 : 44, height: compact ? 40 : 44,
        alignItems: "center", justifyContent: "center", opacity: pressed ? 0.75 : 1,
      })}
      onPress={(event) => {
        event.stopPropagation();
        if (!reduce) {
          pulse.setValue(0);
          Animated.timing(pulse, {
            toValue: 1, duration: liked ? 240 : 430, useNativeDriver: true,
            isInteraction: false, easing: Easing.linear,
          }).start();
        }
        onPress();
      }}
    >
      {liked ? (
        <Animated.View pointerEvents="none" style={{
          position: "absolute", borderWidth: 1.5, borderColor: ink,
          width: size, height: size, borderRadius: size,
          opacity: pulse.interpolate({ inputRange: [0, 0.25, 0.42, 1], outputRange: [0, 0, 0.85, 0] }),
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 2.1] }) }],
        }} />
      ) : null}
      <Animated.View style={{ transform: [{ scale }] }}>
        <Icon name="heart" size={size} color={liked ? ink : tokens.foreground} />
        {liked ? (
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
            overflow: "hidden", transform: [{ translateY: level }, { rotate: wave(1) }],
          }]}>
            <Animated.View style={{ transform: [{ rotate: wave(-1) }, { translateY: Animated.multiply(level, -1) }] }}>
              <Icon name="heart" size={size} color={ink} filled />
            </Animated.View>
          </Animated.View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}
