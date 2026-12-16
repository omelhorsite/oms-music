import React, { useEffect, useRef, useState } from "react";
import { Animated, Platform, Text } from "react-native";
import { formatDuration } from "@/domain/format";
import { useTheme } from "@/theme/provider";
import { useReducedMotion } from "@/ui/motion";
import { scrubLeft, scrubTilt } from "./scrubMath";

/** Só existe durante o arrasto. A posição segue o dedo sem esperar pela mola. */
export function ScrubPreview({ fraction, seconds, width }: {
  fraction: number;
  seconds: number;
  width: number;
}) {
  const { tokens } = useTheme();
  const reduce = useReducedMotion();
  const [tilt] = useState(() => new Animated.Value(0));
  const previous = useRef<{ x: number; time: number } | null>(null);
  const x = fraction * width;
  useEffect(() => {
    const last = previous.current;
    const time = performance.now();
    previous.current = { x, time };
    if (reduce || !last) {
      tilt.setValue(0);
      return;
    }
    tilt.setValue(scrubTilt(x - last.x, time - last.time));
    const settle = setTimeout(() => {
      Animated.spring(tilt, {
        toValue: 0, stiffness: 280, damping: 20,
        useNativeDriver: Platform.OS !== "web", isInteraction: false,
      }).start();
    }, 55);
    return () => {
      clearTimeout(settle);
      tilt.stopAnimation();
    };
  }, [x, tilt, reduce]);

  const bubble = Math.min(width, 88);
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{
        position: "absolute", bottom: 52, left: scrubLeft(fraction, width, bubble),
        width: bubble, alignItems: "center", borderRadius: 18, paddingVertical: 6,
        backgroundColor: tokens.foreground,
        transform: [{ rotate: tilt.interpolate({ inputRange: [-1, 1], outputRange: ["-1deg", "1deg"] }) }],
      }}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{
        color: tokens.background, fontWeight: "700", fontSize: 15, fontVariant: ["tabular-nums"],
      }}>{formatDuration(seconds)}</Text>
    </Animated.View>
  );
}
