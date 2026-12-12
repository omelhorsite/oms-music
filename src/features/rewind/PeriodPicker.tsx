import React from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useT } from "@/i18n";
import { ACCENT } from "@/theme/tokens";
import { Icon } from "@/ui";

const R = "components.music.Rewind";

type Props = {
  year: number | null;
  latest: number;
  onChange: (year: number | null) => void;
};

/** Entre o contador e o fecho, por cima das zonas de toque do StoryPager. */
export function PeriodPicker({ year, latest, onChange }: Props) {
  const t = useT();
  const top = useSafeAreaInsets().top;
  const shown = year ?? latest;

  const arrow = (step: -1 | 1) => {
    const target = shown + step;
    const disabled = target < 1900 || target > latest;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(`${R}.${step === -1 ? "previousYear" : "nextYear"}`)}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => onChange(target)}
        style={({ pressed }) => ({
          alignItems: "center",
          justifyContent: "center",
          width: 44,
          height: 44,
          opacity: disabled ? 0.3 : pressed ? 0.6 : 1,
        })}
      >
        <Icon name={step === -1 ? "chevron-left" : "chevron-right"} color="#ffffff" size={17} />
      </Pressable>
    );
  };

  const choice = (value: number | null) => {
    const selected = year === value;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={value === null ? t(`${R}.introKicker`) : String(value)}
        onPress={() => onChange(value)}
        style={({ pressed }) => ({
          height: 44,
          minWidth: 52,
          alignItems: "center",
          justifyContent: "center",
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Text
          numberOfLines={1}
          style={{
            borderRadius: 16,
            overflow: "hidden",
            paddingHorizontal: 10,
            paddingVertical: 6,
            color: selected ? ACCENT.dark.on : "#ffffff",
            backgroundColor: selected ? ACCENT.dark.fill : "transparent",
            fontVariant: ["tabular-nums"],
            fontSize: 13,
            fontWeight: "700",
          }}
        >
          {value === null ? t(`${R}.allTime`) : String(value)}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      style={{
        position: "absolute",
        top: top + 16,
        alignSelf: "center",
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: "rgba(10,10,14,0.65)",
        borderRadius: 24,
        paddingLeft: 6,
      }}
    >
      {choice(null)}
      {arrow(-1)}
      {choice(shown)}
      {arrow(1)}
    </View>
  );
}
