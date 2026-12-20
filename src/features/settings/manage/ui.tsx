/**
 * Peças pequenas da gestão das músicas: chips de estado, botões densos, a
 * barra de progresso de uma operação e o aviso com "Desfazer". Usam os
 * tokens do tema (claro/escuro) como o resto das Definições.
 */
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, View, type ViewStyle } from "react-native";
import { useTheme } from "@/theme/provider";
import { RADIUS } from "@/theme/tokens";
import { Icon, type IconName } from "@/ui";

export type Tone = "ok" | "warn" | "bad" | "muted" | "run";

const WARN = { dark: "#f2b84b", light: "#8a5300" } as const;

export const useToneColor = (): ((tone: Tone) => string) => {
  const { tokens, ink, scheme } = useTheme();
  return (tone) =>
    tone === "ok"
      ? ink.sync
      : tone === "warn"
        ? WARN[scheme]
        : tone === "bad"
          ? ink.destructive
          : tone === "run"
            ? tokens.foreground
            : tokens.mutedForeground;
};

/** Um chip de estado: ponto (ou rodinha) e texto curto. */
export const StatusChip = ({
  tone,
  label,
  title,
  compact = false,
}: {
  tone: Tone;
  label: string;
  title?: string;
  compact?: boolean;
}) => {
  const { tokens } = useTheme();
  const color = useToneColor()(tone);
  return (
    <View
      accessibilityLabel={title ?? label}
      // @ts-expect-error title is a react-native-web prop (tooltip on hover)
      title={Platform.OS === "web" ? (title ?? label) : undefined}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: tokens.border,
        paddingHorizontal: compact ? 6 : 8,
        height: compact ? 20 : 22,
        backgroundColor: tone === "muted" ? "transparent" : tokens.card,
      }}
    >
      {tone === "run" ? (
        <ActivityIndicator size={10} color={color} style={{ transform: [{ scale: 0.7 }] }} />
      ) : (
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
      )}
      <Text numberOfLines={1} style={{ color: tone === "muted" ? tokens.mutedForeground : tokens.foreground, fontSize: compact ? 11 : 12, fontWeight: "600" }}>
        {label}
      </Text>
    </View>
  );
};

export type ButtonVariant = "primary" | "ghost" | "danger" | "subtle";

export const Btn = ({
  label,
  onPress,
  icon,
  variant = "ghost",
  small = false,
  disabled = false,
  busy = false,
  hint,
  style,
}: {
  label?: string;
  onPress: () => void;
  icon?: IconName;
  variant?: ButtonVariant;
  small?: boolean;
  disabled?: boolean;
  busy?: boolean;
  /** Atalho de teclado mostrado na dica (web). */
  hint?: string;
  style?: ViewStyle;
}) => {
  const { tokens, ink } = useTheme();
  const bg =
    variant === "primary" ? tokens.primary : variant === "subtle" ? tokens.secondary : "transparent";
  const fg =
    variant === "primary" ? tokens.primaryForeground : variant === "danger" ? ink.destructive : tokens.foreground;
  const tooltip = [label, hint ? `(${hint})` : null].filter(Boolean).join(" ");
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      // @ts-expect-error title is a react-native-web prop (tooltip on hover)
      title={Platform.OS === "web" && tooltip ? tooltip : undefined}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        height: small ? 28 : 34,
        minWidth: small ? 28 : 34,
        paddingHorizontal: label ? (small ? 10 : 14) : 0,
        borderRadius: RADIUS,
        borderWidth: variant === "ghost" || variant === "danger" ? 1 : 0,
        borderColor: tokens.border,
        backgroundColor: hovered && variant !== "primary" ? tokens.accent : bg,
        opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        ...style,
      })}
    >
      {busy ? (
        <ActivityIndicator size="small" color={fg} />
      ) : icon ? (
        <Icon name={icon} size={small ? 14 : 16} color={fg} />
      ) : null}
      {label ? (
        <Text numberOfLines={1} style={{ color: fg, fontSize: small ? 12 : 13, fontWeight: "600" }}>
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
};

/** Progresso de uma operação: determinado quando o servidor dá percentagem. */
export const OpProgress = ({ value, tone = "run" }: { value: number | null; tone?: Tone }) => {
  const { tokens } = useTheme();
  const color = useToneColor()(tone === "run" ? "ok" : tone);
  const [phase, setPhase] = useState(0);
  const indeterminate = value == null || value <= 0;
  useEffect(() => {
    if (!indeterminate) return;
    const id = setInterval(() => setPhase((p) => (p + 1) % 20), 80);
    return () => clearInterval(id);
  }, [indeterminate]);
  const clamped = Math.max(0, Math.min(100, value ?? 0));
  return (
    <View style={{ height: 4, borderRadius: 2, backgroundColor: tokens.muted, overflow: "hidden" }}>
      <View
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: indeterminate ? `${phase * 5 - 25}%` : 0,
          width: indeterminate ? "30%" : `${clamped}%`,
          backgroundColor: color,
          borderRadius: 2,
        }}
      />
    </View>
  );
};

export interface ToastState {
  id: number;
  text: string;
  tone?: Tone;
  action?: { label: string; run: () => void };
}

/** O aviso em baixo, com uma acção (normalmente "Desfazer"). 6 s. */
export const Toast = ({ toast, onDone }: { toast: ToastState | null; onDone: () => void }) => {
  const { tokens } = useTheme();
  const color = useToneColor()(toast?.tone ?? "ok");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!toast) return;
    timer.current = setTimeout(onDone, toast.action ? 8000 : 4500);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [toast, onDone]);
  if (!toast) return null;
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: 0, right: 0, bottom: 24, alignItems: "center", zIndex: 50 }}
    >
      <View
        accessibilityLiveRegion="polite"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
          maxWidth: 560,
          marginHorizontal: 16,
          paddingLeft: 14,
          paddingRight: toast.action ? 6 : 16,
          paddingVertical: 8,
          borderRadius: 12,
          backgroundColor: tokens.popover,
          borderWidth: 1,
          borderColor: tokens.border,
          shadowColor: "#000",
          shadowOpacity: 0.25,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        }}
      >
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
        <Text style={{ color: tokens.popoverForeground, fontSize: 14, flexShrink: 1 }}>{toast.text}</Text>
        {toast.action ? (
          <Btn
            small
            variant="subtle"
            label={toast.action.label}
            onPress={() => {
              toast.action?.run();
              onDone();
            }}
          />
        ) : null}
      </View>
    </View>
  );
};

/** Uma tecla, como nas dicas do teclado. */
export const Kbd = ({ children }: { children: string }) => {
  const { tokens } = useTheme();
  return (
    <Text
      style={{
        fontSize: 11,
        fontWeight: "600",
        color: tokens.mutedForeground,
        borderWidth: 1,
        borderColor: tokens.border,
        borderRadius: 4,
        paddingHorizontal: 4,
        paddingVertical: 1,
        fontVariant: ["tabular-nums"],
      }}
    >
      {children}
    </Text>
  );
};

/** Abas simples, em linha (Letra, Processamento, Detalhes). */
export const Tabs = <T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string; badge?: string | null }[];
  value: T;
  onChange: (id: T) => void;
}) => {
  const { tokens } = useTheme();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 4, borderBottomWidth: 1, borderBottomColor: tokens.border }}>
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(tab.id)}
            style={({ hovered }: { pressed: boolean; hovered?: boolean }) => ({
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderBottomWidth: 2,
              marginBottom: -1,
              borderBottomColor: active ? tokens.foreground : "transparent",
              opacity: active || hovered ? 1 : 0.65,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
            })}
          >
            <Text style={{ color: tokens.foreground, fontSize: 14, fontWeight: active ? "700" : "500" }}>{tab.label}</Text>
            {tab.badge ? (
              <Text style={{ color: tokens.mutedForeground, fontSize: 12, fontVariant: ["tabular-nums"] }}>{tab.badge}</Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
};

export const SectionTitle = ({ children, right }: { children: string; right?: React.ReactNode }) => {
  const { tokens } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 }}>
      <Text style={{ flex: 1, color: tokens.mutedForeground, fontSize: 12, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase" }}>
        {children}
      </Text>
      {right}
    </View>
  );
};
