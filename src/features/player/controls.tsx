/**
 * A fila de modos por baixo do transporte, com nomes (auditoria 2026-12-12,
 * melhoria 09). A decisão do que aparece vive em controlsModel.ts; aqui só
 * se desenha: cada botão é ícone + nome, o toque cobre os dois, e o estado
 * aceso também se diz ao leitor de ecrã (accessibilityState.selected).
 */
import React, { useState } from "react";
import { Pressable, Text, View, type ViewStyle } from "react-native";
import { getShellSlots, useShellSlotsVersion } from "@/features/shell/slots";
import { openVisualizer } from "@/features/viz/openVisualizer";
import { useT } from "@/i18n";
import { useJamStore } from "@/jam/store";
import { haptics } from "@/lib/haptics";
import { usePlaybackView } from "@/remote/mirror";
import { useTheme } from "@/theme/provider";
import { Icon, type IconName } from "@/ui";
import { foregroundWash } from "@/ui/uiTheme";
import {
  karaokeAvailability,
  karaokeTarget,
  modeBarSlots,
  moreItems,
  type MoreItem,
} from "./controlsModel";
import { setPlayerMode, togglePlayerMode, usePlayerModeStore } from "./mode";

const NP = "components.music.NowPlayingSheet";
const BB = "components.music.BottomBar";
const K = "native.player";

/**
 * A vista ACTIVA ganha um disco por tras do icone, como o botao da fila no
 * Apple Music (screenshots do dono 2026-08-15).
 */
const modePill = (scheme: "light" | "dark", active: boolean): ViewStyle | undefined =>
  active ? { backgroundColor: foregroundWash(scheme, 0.22) } : undefined;

const TILE_WIDTH = 64;

const ControlLabel = ({ text, active }: { text: string; active: boolean }) => {
  const { tokens } = useTheme();
  return (
    <Text
      numberOfLines={1}
      // O botão já diz o nome pela voz; o texto é só para os olhos.
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{
        maxWidth: TILE_WIDTH,
        fontSize: 11,
        lineHeight: 14,
        fontWeight: active ? "700" : "500",
        color: active ? tokens.foreground : tokens.mutedForeground,
        textAlign: "center",
      }}
    >
      {text}
    </Text>
  );
};

const ModeButton = ({
  icon,
  label,
  accessibilityLabel,
  accessibilityHint,
  active = false,
  onPress,
}: {
  icon: IconName;
  label: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  active?: boolean;
  onPress: () => void;
}) => {
  const { scheme, tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected: active }}
      onPress={() => {
        haptics.select();
        onPress();
      }}
      hitSlop={4}
      style={({ pressed }) => ({
        maxWidth: TILE_WIDTH,
        flex: 1,
        minHeight: 56,
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View
        style={[
          { width: 40, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
          modePill(scheme, active),
        ]}
      >
        <Icon name={icon} size={20} color={active ? tokens.foreground : tokens.mutedForeground} />
      </View>
      <ControlLabel text={label} active={active} />
    </Pressable>
  );
};

/**
 * O botão de aparelhos vem de outro pacote (DevicePicker) e devolve null sem
 * sessão nem TVs; o nome só aparece se ele aparecer (medido, porque daqui
 * não se sabe o que ele decidiu).
 */
const DevicesSlot = () => {
  const t = useT();
  useShellSlotsVersion();
  const CastButton = getShellSlots().castButton;
  const [shown, setShown] = useState(false);
  if (!CastButton) return null;
  return (
    <View
      style={{
        // Sem botão (null) a caixa fica com a largura do nada: sem buraco na fila.
        width: shown ? TILE_WIDTH : undefined,
        minHeight: 56,
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
      }}
    >
      <View
        style={{ height: 36, alignItems: "center", justifyContent: "center" }}
        onLayout={(e) => setShown(e.nativeEvent.layout.width > 0)}
      >
        <CastButton />
      </View>
      {shown ? <ControlLabel text={t("components.music.DevicePicker.devices")} active={false} /> : null}
    </View>
  );
};

export const PlayerMore = () => {
  const t = useT();
  const { tokens } = useTheme();
  const mode = usePlayerModeStore((s) => s.mode);
  const inJam = useJamStore((s) => s.jam != null);
  const karaoke = usePlaybackView((v) => karaokeAvailability(v.song));
  const items = moreItems(mode, inJam, karaoke);
  const pick = (item: MoreItem) => {
    haptics.select();
    switch (item.id) {
      case "cover":
        setPlayerMode("artwork");
        return;
      case "karaoke": {
        const target = karaokeTarget(mode, karaoke);
        if (target) setPlayerMode(target);
        return;
      }
      case "jam":
        togglePlayerMode("jam");
        return;
      case "visualizer":
        setPlayerMode("artwork");
        openVisualizer();
        return;
      case "settings":
        togglePlayerMode("settings");
        return;
    }
  };


  return (
      <View style={{ paddingTop: 4 }}>
        {items.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={t(item.labelKey)}
            accessibilityHint={item.hintKey ? t(item.hintKey) : undefined}
            accessibilityState={{ disabled: item.disabled, selected: item.active }}
            disabled={item.disabled}
            onPress={() => pick(item)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              minHeight: 56,
              paddingHorizontal: 20,
              paddingVertical: 8,
              opacity: item.disabled ? 0.45 : pressed ? 0.6 : 1,
            })}
          >
            <Icon name={item.icon} size={22} color={tokens.foreground} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: tokens.foreground, fontSize: 16, fontWeight: "600" }}>
                {t(item.labelKey)}
              </Text>
              {item.hintKey ? (
                <Text style={{ color: tokens.mutedForeground, fontSize: 13, marginTop: 2 }}>
                  {t(item.hintKey)}
                </Text>
              ) : null}
            </View>
            {item.active ? <Icon name="check" size={18} color={tokens.foreground} /> : null}
          </Pressable>
        ))}
      </View>
  );
};

/**
 * Dispositivos · Letras · Fila · [Jam durante uma sessão] · [o modo do
 * «Mais» que está aceso] · Mais. Letras e Fila continuam a ser MODOS (ver
 * ./mode.ts): carregar no que já está aceso volta à capa.
 */
export const PlayerModeBar = () => {
  const t = useT();
  const mode = usePlayerModeStore((s) => s.mode);
  const inJam = useJamStore((s) => s.jam != null);
  const slots = modeBarSlots(mode, inJam);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-evenly",
        marginTop: 8,
      }}
    >
      <DevicesSlot />
      <ModeButton
        icon="mic-vocal"
        label={t(`${NP}.lyrics`)}
        active={mode === "lyrics"}
        onPress={() => togglePlayerMode("lyrics")}
      />
      <ModeButton
        icon="list-music"
        label={t(`${NP}.queue`)}
        active={mode === "queue"}
        onPress={() => togglePlayerMode("queue")}
      />
      {slots.showJam ? (
        <ModeButton
          icon="users"
          label={t(`${BB}.jam`)}
          accessibilityHint={inJam ? t(`${K}.jamLive`) : undefined}
          active={mode === "jam"}
          onPress={() => togglePlayerMode("jam")}
        />
      ) : null}
      {slots.activeOverflow === "karaoke" ? (
        <ModeButton
          icon="mic"
          label={t(`${K}.karaoke`)}
          accessibilityHint={t(`${K}.backToCover`)}
          active
          onPress={() => setPlayerMode("artwork")}
        />
      ) : slots.activeOverflow === "settings" ? (
        <ModeButton
          icon="audio-waveform"
          label={t(`${K}.controlsAudio`)}
          accessibilityLabel={t(`${K}.audioSettings`)}
          accessibilityHint={t(`${K}.backToCover`)}
          active
          onPress={() => setPlayerMode("artwork")}
        />
      ) : null}
      <ModeButton
        icon="more-horizontal"
        label={t(`${NP}.more`)}
        accessibilityLabel={t(`${K}.controlsMore`)}
        active={mode === "more"}
        onPress={() => togglePlayerMode("more")}
      />
    </View>
  );
};
