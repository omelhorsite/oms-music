/**
 * Filtros e secções de um ecrã (Tudo · Playlists · Álbuns · Artistas).
 * Desde o redesenho de 2026-11-04 não são pílulas: são palavras, a activa a
 * branco com um traço por baixo que desliza até à escolhida, as outras a
 * cinzento (a SectionNav do omelhorsite.pt). O nome e a API ficaram para os
 * ecrãs não mudarem. Rolam na horizontal quando não cabem.
 */
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Pressable,
  ScrollView,
  Text,
  View,
  type LayoutRectangle,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme/provider";
import { EASE_OUT, useReducedMotion } from "./motion";

export interface FilterPill {
  key: string;
  label: string;
}

export interface FilterPillsProps {
  pills: FilterPill[];
  activeKey: string;
  onChange: (key: string) => void;
  scrollable?: boolean;
  /**
   * Leading/trailing inset of the scrollable strip. Defaults to the screen
   * gutter (20); narrow hosts (the desktop sidebar) pass their own so the
   * words line up with the content around them instead of the screen edge.
   */
  contentPaddingHorizontal?: number;
  style?: StyleProp<ViewStyle>;
}

const TAB_HEIGHT = 40;

export const FilterPills = ({
  pills,
  activeKey,
  onChange,
  scrollable = true,
  contentPaddingHorizontal = 20,
  style,
}: FilterPillsProps) => {
  const { tokens } = useTheme();
  const reduce = useReducedMotion();
  const [layouts, setLayouts] = useState<Record<string, LayoutRectangle>>({});
  // Animate the two ends of the underline separately, on the native driver.
  const [bar] = useState(() => {
    const left = new Animated.Value(0);
    const right = new Animated.Value(0);
    return {
      left, right,
      center: Animated.divide(Animated.add(left, right), 2),
      scale: Animated.divide(Animated.subtract(right, left), 2),
    };
  });
  const lastX = useRef<number | null>(null);
  // Acende no toque, antes de o ecrã acabar de trocar.
  // Vale só enquanto o ecrã ainda não mudou o activeKey.
  const [pending, setPending] = useState<{ key: string; from: string } | null>(null);
  if (pending && pending.from !== activeKey) setPending(null);
  const shownKey = pending?.key ?? activeKey;

  const active = layouts[shownKey];

  useEffect(() => {
    if (!active) return;
    const previous = lastX.current;
    lastX.current = active.x;
    const end = active.x + active.width;
    if (previous === null || reduce) {
      bar.left.setValue(active.x);
      bar.right.setValue(end);
      return;
    }
    const edge = (value: Animated.Value, toValue: number, trailing: boolean) =>
      Animated.timing(value, {
        toValue, duration: 230, delay: trailing ? 45 : 0,
        easing: EASE_OUT, useNativeDriver: true, isInteraction: false,
      });
    const move = Animated.parallel([
      edge(bar.left, active.x, active.x > previous),
      edge(bar.right, end, active.x < previous),
    ]);
    move.start();
    return () => move.stop();
  }, [active, bar, reduce]);

  const row = (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 22, height: TAB_HEIGHT }}>
      {active ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: -1,
            bottom: 4,
            height: 2,
            backgroundColor: tokens.foreground,
            transform: [{ translateX: bar.center }, { scaleX: bar.scale }],
            width: 2,
          }}
        />
      ) : null}
      {pills.map((pill) => {
        const isActive = pill.key === shownKey;
        return (
          <Pressable
            key={pill.key}
            onPress={() => {
              if (pill.key === activeKey) return;
              haptics.select();
              setPending({ key: pill.key, from: activeKey });
              onChange(pill.key);
            }}
            onLayout={(e) => {
              const layout = e.nativeEvent.layout;
              setLayouts((prev) => {
                const prevLayout = prev[pill.key];
                if (prevLayout && prevLayout.x === layout.x && prevLayout.width === layout.width) {
                  return prev;
                }
                return { ...prev, [pill.key]: layout };
              });
            }}
            hitSlop={{ top: 4, bottom: 4, left: 10, right: 10 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            style={{ height: TAB_HEIGHT, justifyContent: "center" }}
          >
            {({ pressed }) => (
              <Text
                style={{
                  color: isActive ? tokens.foreground : tokens.mutedForeground,
                  fontSize: 16,
                  fontWeight: isActive ? "700" : "500",
                  opacity: pressed ? 0.6 : 1,
                }}
              >
                {pill.label}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );

  if (!scrollable) return <View style={style}>{row}</View>;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: contentPaddingHorizontal }}
      style={style}
    >
      {row}
    </ScrollView>
  );
};
