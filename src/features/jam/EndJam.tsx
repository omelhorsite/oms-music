import React, { useRef, useState } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import { useT } from "@/i18n";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme/provider";
import { Icon } from "@/ui/icons";
import { useReducedMotion } from "@/ui/motion";
import { useGutter } from "@/ui/page";

const HOLD_MS = 1050;

/** Releasing inside confirms a completed hold. A tap, keyboard or VoiceOver
 * activation still opens the regular confirmation. Scrolling cancels. */
export function EndJam({ label, busy, ask, end }: {
  label: string;
  busy: boolean;
  ask: () => void;
  end: () => void;
}) {
  const hint = useT()("native.jam.holdEnd");
  const { ink, tokens } = useTheme();
  const gutter = useGutter();
  const reduce = useReducedMotion();
  const [fill] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);
  const started = useRef<number | null>(null);
  const stop = () => {
    fill.stopAnimation();
    fill.setValue(0);
  };
  return (
    <Pressable
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={reduce ? undefined : hint}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onPressIn={() => {
        started.current = performance.now();
        if (!reduce) Animated.timing(fill, {
          toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: true,
        }).start();
      }}
      onPressOut={stop}
      onTouchCancel={() => { started.current = null; stop(); }}
      onPress={(event) => {
        const duration = started.current == null ? 0 : performance.now() - started.current;
        started.current = null;
        haptics.press();
        const pointer = event.nativeEvent as typeof event.nativeEvent & { detail?: number };
        if (duration >= HOLD_MS && (pointer.touches || pointer.detail) && !reduce) end();
        else ask();
      }}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", gap: 14, minHeight: 60,
        marginHorizontal: gutter, paddingHorizontal: 10, borderRadius: 12, overflow: "hidden",
        opacity: busy ? 0.45 : 1, backgroundColor: pressed ? tokens.secondary : "transparent",
      })}>
      <Animated.View pointerEvents="none" style={{
        position: "absolute", left: 0, top: 0, bottom: 0, width, opacity: 0.17,
        backgroundColor: ink.destructive,
        transform: [{ translateX: fill.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) }],
      }} />
      <Icon name="x" size={20} color={ink.destructive} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ color: ink.destructive, fontSize: 16, fontWeight: "600" }}>{label}</Text>
        {!reduce && <Text style={{ color: tokens.mutedForeground, fontSize: 13 }}>{hint}</Text>}
      </View>
    </Pressable>
  );
}
