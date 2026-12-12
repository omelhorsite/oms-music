import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Icon } from "./icons";
import { gradientBackground, linearGradient } from "./uiTheme";
import { BRAND, BRAND_LOGO, LIKED_GRADIENT, RADIUS } from "@/theme/tokens";

export interface LikedArtworkProps {
  size: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export const LikedArtwork = ({ size, borderRadius = RADIUS, style }: LikedArtworkProps) => {
  return (
    <View
      accessible={false}
      style={[
        {
          width: size,
          height: size,
          borderRadius,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: BRAND,
          ...gradientBackground(linearGradient("145deg", ...LIKED_GRADIENT)),
        },
        style,
      ]}
    >
      <Icon name="heart" size={size * 0.48} color={BRAND_LOGO} filled />
    </View>
  );
};
