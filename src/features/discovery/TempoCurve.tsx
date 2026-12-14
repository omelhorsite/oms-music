import React from "react";
import { View } from "react-native";
import { Image } from "expo-image";
import { useTheme } from "@/theme/provider";
import { ACCENT } from "@/theme/tokens";
import { toBase64 } from "@/ui/iconSvg";

// The list below gives the accessible numeric equivalent. A gap means
// unknown BPM and is deliberately never bridged by an invented estimate.
export function TempoCurve({ values, step }: { values: (number | null)[]; step?: number }) {
  const { tokens, scheme } = useTheme();
  const measured = values.filter((n): n is number => n !== null);
  if (measured.length < 2) return null;
  const high = Math.max(...measured);
  const low = Math.min(...measured);
  const range = Math.max(20, high - low);
  const points = values.map((value, i) => value === null ? null : ({
    x: Math.round(12 + 296 * i / (values.length - 1)),
    y: Math.round(36 - 48 * (value - (high + low) / 2) / range),
  }));
  let path = "";
  let dots = "";
  const ink = ACCENT[scheme].ink;
  const violet = scheme === "dark" ? "#b483ff" : "#8a45ba";
  points.forEach((point, i) => {
    if (!point) return;
    const { x, y } = point;
    const prev = points[i - 1];
    if (prev) {
      const mid = (prev.x + x) / 2;
      path += `C${mid} ${prev.y} ${mid} ${y} ${x} ${y}`;
    } else path += `M${x} ${y}`;
    dots += `<circle cx="${x}" cy="${y}" r="${i === step ? 7 : 4}" fill="${i === step ? ink : violet}" stroke="${tokens.card}" stroke-width="2"/>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="72" viewBox="0 0 320 72">
    <defs><linearGradient id="l" gradientUnits="userSpaceOnUse" x1="0" x2="320" y1="0" y2="0">
      <stop stop-color="${violet}"/><stop offset="1" stop-color="${ink}"/>
    </linearGradient></defs>
    <path d="${path}" stroke="url(#l)" fill="none" stroke-width="3"/>${dots}</svg>`;
  return (
    <View style={{ padding: 8, backgroundColor: tokens.card, borderRadius: 18 }}>
      <Image alt="" accessible={false} contentFit="fill" transition={0}
        source={{ uri: "data:image/svg+xml;base64," + toBase64(svg) }} style={{ width: "100%", height: 72 }} />
    </View>
  );
}
