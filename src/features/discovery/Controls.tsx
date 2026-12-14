import React, { type ReactNode } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useContentBottomPadding } from "@/features/shell/metrics";
import { useTheme } from "@/theme/provider";
import { ACCENT } from "@/theme/tokens";
import { Icon, type IconName } from "@/ui";
import { PressableScale } from "@/ui/motion";
import { useGutter } from "@/ui/page";

export function Page({ title, children }: { title: string; children: ReactNode }) {
  const top = useSafeAreaInsets().top;
  const bottom = useContentBottomPadding();
  const gutter = useGutter();
  const { tokens } = useTheme();
  return (
    <View style={{ flex: 1, paddingTop: top + 8, backgroundColor: tokens.background }}>
      <Text accessibilityRole="header" style={{ color: tokens.foreground, marginLeft: 60, fontWeight: "700", fontSize: 24, lineHeight: 44 }}>
        {title}
      </Text>
      <ScrollView contentContainerStyle={{ paddingTop: 16, paddingHorizontal: gutter, paddingBottom: bottom + 20 }}>
        <View style={{ width: "100%", maxWidth: 520, alignSelf: "center", gap: 16 }}>
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

export function Action({ label, onPress, icon, primary, disabled, busy, round }: {
  label: string; onPress(): void; icon?: IconName; primary?: boolean;
  disabled?: boolean; busy?: boolean; round?: number;
}) {
  const { tokens, scheme } = useTheme();
  const color = primary ? ACCENT[scheme].on : tokens.foreground;
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
      style={{ minHeight: round ?? 50, width: round, paddingHorizontal: round ? 0 : 14, gap: 7,
        alignItems: "center", justifyContent: "center", borderRadius: 40, flexDirection: "row", opacity: disabled ? 0.45 : 1,
        backgroundColor: primary ? ACCENT[scheme].fill : tokens.secondary }}>
      {busy ? <ActivityIndicator color={color} /> : icon && <Icon name={icon} filled={icon === "play" || icon === "pause"}
        color={color} size={round ? 24 : 18} />}
      {!round && <Text style={{ flexShrink: 1, fontSize: 15, fontWeight: "700", textAlign: "center", color }}>{label}</Text>}
    </PressableScale>
  );
}

export function Progress({ progress }: { progress: number }) {
  const { tokens, scheme } = useTheme();
  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
      style={{ gap: 4, flexDirection: "row" }}>
      {Array.from({ length: 12 }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 5, borderRadius: 4, backgroundColor: tokens.border, overflow: "hidden" }}>
          <View style={{ width: `${100 * Math.min(1, Math.max(0, progress * 12 - i))}%`, height: 5, backgroundColor: ACCENT[scheme].ink }} />
        </View>
      ))}
    </View>
  );
}
