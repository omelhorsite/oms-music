import React from "react";
import { Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useTheme } from "@/theme/provider";
import { ACCENT } from "@/theme/tokens";
import { Icon } from "@/ui";
import { PressableScale } from "@/ui/motion";
import { useGutter } from "@/ui/page";
import { useDiscoveryCopy } from "./copy";

export function DiscoveryLinks() {
  const { tokens, scheme } = useTheme();
  const t = useDiscoveryCopy();
  const router = useRouter();
  const gutter = useGutter();
  return (
    <View style={{ marginHorizontal: gutter, marginTop: 16, flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {(["rediscover", "journey"] as const).map(key => (
        <View key={key} style={{ flex: 1, minWidth: 134 }}>
          <PressableScale accessibilityRole="link" onPress={() => router.push(("/" + key) as Href)}
            style={{ backgroundColor: tokens.card, borderRadius: 16, paddingHorizontal: 12,
              borderWidth: 1, borderColor: tokens.border, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 9 }}>
            <Icon name={key === "rediscover" ? "sparkles" : "audio-waveform"} color={ACCENT[scheme].ink} size={19} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: tokens.foreground, fontWeight: "700", fontSize: 15 }}>{t[key]}</Text>
              <Text style={{ color: tokens.mutedForeground, fontSize: 12 }}>{key === "rediscover" ? t.daily : t.direction}</Text>
            </View>
          </PressableScale>
        </View>
      ))}
    </View>
  );
}
