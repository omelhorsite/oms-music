/** A measured, scrollable card. Do not start animating until the first
 * layout resolves, so a press near the lower edge never flashes offscreen. */
import React, { useState } from "react";
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { menuFrame, type PopoverAnchor, type PopoverSide } from "./popoverPosition";
import { useTween } from "./motion";
import { heavyShadow } from "./uiTheme";
import { useT } from "@/i18n";
import { useTheme } from "@/theme/provider";

export interface PopoverProps {
  visible: boolean;
  /** A keyboard invocation without coordinates opens in the centre. */
  anchor: PopoverAnchor | null;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
  maxHeight?: number;
  side?: PopoverSide;
  /** Track menus open from the press and lightly dim the underlying list. */
  contextual?: boolean;
}

export const Popover = (props: PopoverProps) => props.visible ? <OpenPopover {...props} /> : null;

const OpenPopover = ({
  anchor,
  onClose,
  children,
  width = 300,
  maxHeight = 480,
  side,
  contextual = false,
}: PopoverProps) => {
  const { tokens } = useTheme();
  const closeLabel = useT()("native.common.close");
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [measured, setMeasured] = useState<number | null>(null);
  const position = menuFrame(anchor, window, insets, { width, height: measured ?? maxHeight },
    side ?? (contextual ? undefined : {}));
  const progress = useTween(measured == null ? 0 : 1, { duration: 165 });
  const from = (start: number, end = 0) => progress.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
  const heightLimit = Math.max(1, Math.min(maxHeight, window.height - insets.top - insets.bottom - 16));

  return (
    <Modal transparent statusBarTranslucent animationType="none" onRequestClose={onClose}>
      {contextual && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill,
          { backgroundColor: "rgba(0,0,0,0.28)", opacity: progress }]} />
      )}
      <Pressable
        accessible={!contextual}
        focusable={!contextual}
        accessibilityElementsHidden={contextual}
        importantForAccessibility={contextual ? "no-hide-descendants" : "auto"}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View
        onLayout={(event) => setMeasured(Math.ceil(event.nativeEvent.layout.height))}
        accessibilityRole={contextual ? "menu" : undefined}
        {...(Platform.OS === "web" && contextual ? { onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
          if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
          const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])'));
          if (!items.length) return;
          event.stopPropagation();
          event.preventDefault();
          const i = items.indexOf(document.activeElement as HTMLElement);
          const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
            : (i + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        } } : {})}
        onAccessibilityEscape={onClose}
        style={[
          {
            position: "absolute",
            left: position.left,
            top: position.top,
            width: position.width,
            maxHeight: heightLimit,
            borderRadius: contextual ? 18 : 12,
            backgroundColor: tokens.popover,
            borderWidth: 1,
            borderColor: tokens.border,
            paddingVertical: 6,
            overflow: "hidden",
            opacity: progress,
            transform: contextual ? [
              { translateX: from(position.originX * 0.1) },
              { translateY: from(position.originY * 0.1) },
              { scale: from(0.9, 1) },
            ] : undefined,
          },
          heavyShadow,
        ]}
      >
        <ScrollView bounces={false} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      </Animated.View>
    </Modal>
  );
};
