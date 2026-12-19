import React, { memo, useEffect, useMemo, useState } from "react";
import { Animated, Easing, View } from "react-native";
import { useIsFocused } from "expo-router";
import { useTheme } from "@/theme/provider";
import { BRAND, BRAND_LOGO } from "@/theme/tokens";
import { useReducedMotion } from "./motion";
import { NATIVE_DRIVER } from "./nativeDriver";

const samples = Array.from({ length: 25 }, (_, i) => i / 24);
const phaseAt = (time: number) => 2 * Math.PI * time;

/** One native clock for all strokes. No React renders on audio or animation ticks. */
export const MusicSignal = memo(function MusicSignal({
  playing = true, working = false, size = 28,
}: { playing?: boolean; working?: boolean; size?: number }) {
  const { scheme } = useTheme();
  const focused = useIsFocused();
  const reduce = useReducedMotion();
  const [phase] = useState(() => new Animated.Value(0));
  const [spread] = useState(() => new Animated.Value(playing ? 1 : 0));
  useEffect(() => {
    if (!playing || !focused || reduce) return;
    phase.setValue(0);
    const loop = Animated.loop(Animated.timing(phase, {
      toValue: 1, duration: working ? 3200 : 2100, easing: Easing.linear, useNativeDriver: NATIVE_DRIVER, isInteraction: false,
    }));
    loop.start();
    return () => loop.stop();
  }, [phase, playing, focused, reduce, working]);

  useEffect(() => {
    if (reduce || !focused) {
      spread.setValue(playing ? 1 : 0);
      return;
    }
    const animation = Animated.timing(spread, {
      toValue: playing ? 1 : 0, duration: playing ? 430 : 370,
      easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE_DRIVER, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [playing, focused, reduce, spread]);

  const strokes = useMemo(() => {
    const violet = scheme === "dark" ? "#cb84f6" : BRAND;
    const gold = scheme === "dark" ? BRAND_LOGO : "#876400";
    const wave = (fn: (a: number) => number) => phase.interpolate({
      inputRange: samples, outputRange: samples.map((v) => fn(phaseAt(v))),
    });
    if (working) return Array.from({ length: 34 }, (_, i) => {
      const angle = 2.4 * i;
      const r = Math.sqrt((i + 1) / 34) * size * 0.37;
      const x = r * Math.cos(angle), y = r * Math.sin(angle);
      const turn = (a: number) => 1.22 * Math.sin(a + x / size) + 0.52 * Math.cos(2 * a + y / size);
      const bend = (a: number) => 0.67 * y + size * 0.11 * Math.sin(3 * a + x * 6 / size);
      return <Animated.View key={i} style={{
        position: "absolute", width: Math.max(1.3, size * 0.027), height: size * (0.07 + (i % 5) * 0.016),
        backgroundColor: x < 0 ? violet : gold, borderRadius: size, opacity: 0.68 + (i % 4) * 0.1,
        transform: [
          { translateX: wave((a) => x * Math.cos(turn(a)) - bend(a) * Math.sin(turn(a))) },
          { translateY: wave((a) => x * Math.sin(turn(a)) + bend(a) * Math.cos(turn(a))) },
          { rotate: phase.interpolate({ inputRange: samples, outputRange: samples.map((s) => (turn(phaseAt(s)) + 0.45 * Math.sin(angle + 2 * phaseAt(s))) + "rad") }) },
        ],
      }} />;
    });
    return Array.from({ length: 8 }, (_, i) => {
      const offset = i - 3.5;
      const delay = Math.abs(offset) * 0.052;
      const open = spread.interpolate({ inputRange: [delay, delay + 0.8], outputRange: [0, 1], extrapolate: "clamp" });
      const collapsedX = Math.sign(offset) * size * 0.116;
      const height = wave((a) => (1 - 0.13 * Math.abs(offset)) * (0.65 + 0.31 * Math.sin(3 * a + i * 1.72) + 0.19 * Math.cos(5 * a - i * 0.8)));
      return <Animated.View key={i} style={{
        position: "absolute", width: size * 0.064, height: size * 0.7, borderRadius: size * 0.032,
        backgroundColor: i === 2 || i === 5 || i === 7 ? violet : gold,
        opacity: i === 1 || i === 5 ? 1 : open,
        transform: [
          { translateX: Animated.add(collapsedX, Animated.multiply(open, size * 0.101 * offset - collapsedX)) },
          { scaleX: Animated.subtract(1.9, Animated.multiply(0.9, open)) },
          { scaleY: Animated.add(0.77, Animated.multiply(open, Animated.subtract(height, 0.77))) },
        ],
      }} />;
    });
  }, [phase, spread, working, size, scheme]);
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>{strokes}</View>;
});
