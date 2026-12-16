import React, { useLayoutEffect, useRef, useState } from "react";
import { Animated, StyleSheet } from "react-native";
import { ACCENT } from "@/theme/tokens";
import { useTheme } from "@/theme/provider";
import { EASE_OUT, useReducedMotion } from "./motion";
import { rowEditOffset } from "./rowDragMath";

export interface RowMotion { from: number; to: number; at?: number }

/** Reflow only mounted neighbours after a quick action. No timers per frame,
 * no layout measurements and no replay when scrolling a new cell into view. */
export function RowEditMotion({ motion, index, height, children }: {
  motion?: RowMotion;
  index: number;
  height: number;
  children: React.ReactNode;
}) {
  const { scheme } = useTheme();
  const reduce = useReducedMotion();
  const previous = useRef<RowMotion | undefined>(undefined);
  const [offset] = useState(() => new Animated.Value(0));
  const [glow] = useState(() => new Animated.Value(0));

  useLayoutEffect(() => {
    const changed = motion && motion !== previous.current &&
      (previous.current !== undefined || (motion.to === index && motion.at != null && Date.now() - motion.at < 180));
    previous.current = motion;
    if (!changed || reduce) {
      offset.setValue(0);
      glow.setValue(0);
      return;
    }
    const distance = rowEditOffset(index, motion.from, motion.to);
    const destination = index === motion.to;
    if (!distance && !destination) return;
    // Do not fly across hundreds of rows if the destination was offscreen.
    offset.setValue(Math.sign(distance) * Math.min(destination ? 14 : height, Math.abs(distance) * height));
    glow.setValue(destination ? 0.16 : 0);
    const anim = Animated.parallel([
      Animated.timing(offset, { toValue: 0, duration: 205, easing: EASE_OUT, useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0, duration: 520, easing: EASE_OUT, useNativeDriver: true }),
    ]);
    anim.start();
    return () => {
      anim.stop();
      offset.setValue(0);
      glow.setValue(0);
    };
  }, [motion, height, index, reduce, offset, glow]);

  return (
    <Animated.View style={{ transform: [{ translateY: offset }] }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
        borderRadius: 10, backgroundColor: ACCENT[scheme].ink, opacity: glow,
      }]} />
      {children}
    </Animated.View>
  );
}
