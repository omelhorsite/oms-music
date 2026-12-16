/**
 * Shared button primitives: the 56px primary play FAB and the ghost icon
 * button used by the ActionBar, tiles and sheets.
 */
import React from "react";
import { ActivityIndicator, Animated, Platform, Pressable, type StyleProp, type ViewStyle } from "react-native";
import { Icon, type IconName } from "./icons";
import { PlaybackGlyph } from "./PlaybackGlyph";
import { useReducedMotion } from "./motion";
import { magneticOffset } from "./motionMath";
import { heavyShadow } from "./uiTheme";
import { useTheme } from "@/theme/provider";
import { ACCENT } from "@/theme/tokens";

export interface PlayFabProps {
  playing?: boolean;
  loading?: boolean;
  onPress: () => void;
  /** Diameter; ActionBar uses 56, tiles 40. */
  size?: number;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
}

/** Round play/pause button: branco com o glifo preto no escuro (o do omelhorsite), o inverso no claro. */
export const PlayFab = ({
  playing = false,
  loading = false,
  onPress,
  size = 56,
  accessibilityLabel,
  style,
}: PlayFabProps) => {
  const { scheme } = useTheme();
  const reduce = useReducedMotion();
  const [offset] = React.useState(() => new Animated.ValueXY());
  const magnetic = Platform.OS === "web" && !reduce ? {
    onPointerMove: (e: { pointerType: string; clientX: number; clientY: number; currentTarget: HTMLElement }) => {
      if (e.pointerType !== "mouse") return;
      const rect = e.currentTarget.getBoundingClientRect();
      offset.setValue({ x: magneticOffset(e.clientX - rect.left, rect.width), y: magneticOffset(e.clientY - rect.top, rect.height) });
    },
    onPointerLeave: () => Animated.spring(offset, { toValue: { x: 0, y: 0 }, stiffness: 280, damping: 22, useNativeDriver: false }).start(),
  } : {};
  return (
    <Pressable
      {...(magnetic as object)}
      onPress={onPress}
      // NOT disabled while loading (owner report 2026-08-16, points 1-2:
      // "the play button does not respond in that interval"). The spinner
      // says the engine is working on it, not that the control is dead:
      // toggle() runs on INTENT (engine.toggle), so cancelling a load that
      // is taking too long is exactly what a user pressing it then means,
      // and disabling the one control that can cancel left them stuck
      // watching a spinner with no way out.
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: ACCENT[scheme].fill,
          alignItems: "center",
          justifyContent: "center",
          transform: [{ scale: pressed && !reduce ? 0.96 : 1 }],
        },
        heavyShadow,
        style,
      ]}
    >
      <Animated.View pointerEvents="none" style={reduce ? undefined : { transform: offset.getTranslateTransform() }}>
        {loading ? (
          <ActivityIndicator color={ACCENT[scheme].on} />
        ) : (
          <PlaybackGlyph playing={playing} size={size * 0.42} color={ACCENT[scheme].on} />
        )}
      </Animated.View>
    </Pressable>
  );
};

export interface GhostIconButtonProps {
  icon: IconName;
  onPress: () => void;
  /** Active state renders in `primary` (offline toggle, liked heart...). */
  active?: boolean;
  filled?: boolean;
  disabled?: boolean;
  size?: number;
  color?: string;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
}

/** Borderless icon button with a 44pt hit target. */
export const GhostIconButton = ({
  icon,
  onPress,
  active = false,
  filled = false,
  disabled = false,
  size = 20,
  color,
  accessibilityLabel,
  style,
}: GhostIconButtonProps) => {
  const { tokens, scheme } = useTheme();
  // O coração gostado é sempre o lilás calmo das Gostadas (ronda 2).
  const likedHeart = icon === "heart" && filled;
  // Ícones cinzentos; o activo (e o coração gostado) a branco. Nada de cor.
  const tint = color ?? (likedHeart || active ? ACCENT[scheme].ink : tokens.foreground);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      style={({ pressed }) => [
        {
          width: 44,
          height: 44,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? 0.4 : pressed ? 0.6 : active ? 1 : 0.85,
        },
        style,
      ]}
    >
      <Icon name={icon} size={size} color={tint} filled={filled || (active && icon === "heart")} />
    </Pressable>
  );
};
