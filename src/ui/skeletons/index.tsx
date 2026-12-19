/**
 * Loading skeletons: a pulsing base block plus the shapes the screens use
 * (tile squares, circular artist discs, song rows, hero header).
 */
import React, { useEffect, useState } from "react";
import { Animated, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import { useReducedMotion } from "../motion";
import { heroArtSizeMobile } from "../breakpoints";
import { useDesktopShell } from "../shellLayout";
import { SONG_ROW_HEIGHT } from "../SongRow";
import { TILE_WIDTH } from "../Tile";
import { useTheme } from "@/theme/provider";
import { RADIUS } from "@/theme/tokens";
import { NATIVE_DRIVER } from "../nativeDriver";

// A list with dozens of blocks needs one clock, not a loop per block.
const pulse = new Animated.Value(0.55);
let users = 0;
let pulseLoop: Animated.CompositeAnimation | undefined;
const acquirePulse = () => {
  if (++users === 1) {
    const step = (toValue: number) => Animated.timing(pulse, {
      toValue, duration: 700, useNativeDriver: NATIVE_DRIVER, isInteraction: false,
    });
    pulseLoop = Animated.loop(Animated.sequence([step(1), step(0.55)]));
    pulseLoop.start();
  }
  return () => {
    if (--users === 0) {
      pulseLoop?.stop();
      pulseLoop = undefined;
    }
  };
};

/** Keep the outgoing placeholders in place as a short, inert overlay.
 * Actual results lay out immediately and keep their identity throughout. */
export const SkeletonHandoff = ({ loading, skeleton, children }: {
  loading: boolean;
  skeleton: React.ReactNode;
  children: React.ReactNode;
}) => {
  const reduce = useReducedMotion();
  const { tokens } = useTheme();
  const [shown, setShown] = useState(loading);
  const [opacity] = useState(() => new Animated.Value(1));
  if (loading && !shown) setShown(true);

  useEffect(() => {
    if (loading || !shown) return;
    const exit = Animated.timing(opacity, {
      toValue: 0, duration: reduce ? 0 : 155, useNativeDriver: NATIVE_DRIVER, isInteraction: false,
    });
    exit.start(({ finished }) => { if (finished) setShown(false); });
    return () => {
      exit.stop();
      opacity.setValue(1);
    };
  }, [loading, shown, opacity, reduce]);

  return (
    <View>
      {!loading && children}
      {shown && (loading || !reduce) ? (
        <Animated.View
          key="skeleton"
          style={loading ? undefined : [
            StyleSheet.absoluteFill,
            { opacity, backgroundColor: tokens.background, overflow: "hidden" },
          ]}
          pointerEvents={loading ? "auto" : "none"}
          accessibilityElementsHidden={!loading}
          importantForAccessibility={loading ? "auto" : "no-hide-descendants"}
          aria-hidden={!loading}
        >
          {skeleton}
        </Animated.View>
      ) : null}
    </View>
  );
};

export interface SkeletonProps {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  circle?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const Skeleton = ({
  width = "100%",
  height = 16,
  borderRadius = RADIUS,
  circle = false,
  style,
}: SkeletonProps) => {
  const { tokens } = useTheme();
  const reduce = useReducedMotion();
  useEffect(() => reduce ? undefined : acquirePulse(), [reduce]);

  const resolvedHeight = circle && typeof width === "number" ? width : height;

  return (
    <Animated.View
      style={[
        {
          width,
          height: resolvedHeight,
          borderRadius: circle && typeof width === "number" ? width / 2 : borderRadius,
          backgroundColor: tokens.muted,
          opacity: reduce ? 0.7 : pulse,
        },
        style,
      ]}
    />
  );
};

export const CircleSkeleton = ({ size }: { size: number }) => (
  <Skeleton width={size} circle />
);

export const TileSkeleton = ({ width = TILE_WIDTH }: { width?: number }) => (
  <View style={{ width, padding: 12, gap: 12 }}>
    <Skeleton width={width - 24} height={width - 24} />
    <Skeleton width={width - 48} height={12} />
    <Skeleton width={width - 80} height={10} />
  </View>
);

export const SongRowSkeleton = () => (
  <View
    style={{
      height: SONG_ROW_HEIGHT,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 12,
    }}
  >
    <Skeleton width={28} height={12} />
    <Skeleton width={40} height={40} />
    <View style={{ flex: 1, gap: 6 }}>
      <Skeleton width="60%" height={12} />
      <Skeleton width="35%" height={10} />
    </View>
    <Skeleton width={40} height={12} />
  </View>
);

export const SongTableSkeleton = ({ rows = 8 }: { rows?: number }) => (
  <View>
    {Array.from({ length: rows }, (_, i) => (
      <SongRowSkeleton key={i} />
    ))}
  </View>
);

export const HeroSkeleton = ({ artist = false }: { artist?: boolean }) => {
  const { height, width } = useWindowDimensions();
  const desktopShell = useDesktopShell();
  // Mesma geometria do Hero real (ponto 16): capa de coleccao grande e
  // centrada no mobile; no desktop e no disco do artista, o tamanho antigo
  // a esquerda - senao o esqueleto "salta" quando o hero verdadeiro monta.
  const collectionCover = !artist && !desktopShell;
  const art = collectionCover ? heroArtSizeMobile(width) : artist ? 136 : 176;
  return (
    <View
      style={{
        minHeight: Math.round(height * (artist ? 0.42 : 0.36)),
        justifyContent: "flex-end",
        paddingHorizontal: 24,
        paddingBottom: 16,
        gap: 16,
      }}
    >
      <View style={{ alignItems: collectionCover ? "center" : "flex-start" }}>
        <Skeleton width={art} height={art} circle={artist} borderRadius={RADIUS + 4} />
      </View>
      <View style={{ gap: 8 }}>
        <Skeleton width={80} height={10} />
        <Skeleton width={240} height={28} />
        <Skeleton width={160} height={12} />
      </View>
    </View>
  );
};
