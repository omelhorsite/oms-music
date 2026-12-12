import React, { useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { uuid } from "expo-modules-core";
import { oms } from "@/api/oms";
import type { AssistantTicket } from "@/api/queries/assistantChats";
import { useSessionStore } from "@/auth/session";
import { isApiError } from "@/domain/api";
import { useContentBottomPadding, useContentTopPadding } from "@/features/shell/metrics";
import { useLocale, useT } from "@/i18n";
import { haptics } from "@/lib/haptics";
import { pushNotice } from "@/lib/noticeBus";
import { useTheme } from "@/theme/provider";
import { GhostIconButton, Icon } from "@/ui";
import { MusicSignal } from "@/ui/MusicSignal";
import { PageHeader, pageType, useGutter } from "@/ui/page";
import { ticketDraft, ticketPayload, ticketReceipt, ticketsUrl, type TicketDraft, type TicketTurn } from "./tickets";

const A = "components.music.Assistant";

export function TicketLink({ ticket }: { ticket?: AssistantTicket }) {
  const t = useT();
  const locale = useLocale();
  const { tokens } = useTheme();
  const label = ticket ? t(`${A}.viewTicket`, { id: String(ticket.id) }) : t(`${A}.myTickets`);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={ticket ? `${label} · ${ticket.subject}` : label}
      onPress={() => void WebBrowser.openBrowserAsync(ticketsUrl(locale, ticket)).catch(() => pushNotice(`${A}.linkError`))}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48,
        backgroundColor: pressed ? tokens.secondary : "transparent",
      })}
    >
      <Icon name={ticket ? "circle-check" : "history"} size={20} color={tokens.foreground} />
      <View style={{ flex: 1 }}>
        <Text style={[pageType.body, { color: tokens.foreground, fontWeight: "600" }]}>{label}</Text>
        {ticket ? <Text style={[pageType.meta, { color: tokens.mutedForeground }]}>{ticket.subject}</Text> : null}
      </View>
      <Icon name="chevron-right" size={18} color={tokens.mutedForeground} />
    </Pressable>
  );
}

// Drafts are deliberately separate from music chat. Only the turns written
// here reach the drafter, which cannot open a ticket or control the player.
export function SupportChat({ onClose }: { onClose: () => void }) {
  const owner = useSessionStore((s) => s.user?.id ?? s.session?.user_id);
  return <Conversation key={owner} owner={owner} onClose={onClose} />;
}

function Conversation({ owner, onClose }: { owner?: string; onClose: () => void }) {
  const { tokens } = useTheme();
  const t = useT();
  const gutter = useGutter();
  const top = useContentTopPadding(12);
  const bottom = useContentBottomPadding();
  const scroll = useRef<ScrollView>(null);
  const lock = useRef(false);
  const [requestId, setRequestId] = useState<string>();
  const [pending, setPending] = useState(false);
  const [turns, setTurns] = useState<TicketTurn[]>([]);
  const [input, setInput] = useState("");
  const [draft, setDraft] = useState<TicketDraft>();
  const [ticket, setTicket] = useState<AssistantTicket>();
  const [error, setError] = useState<string>();
  const payload = draft && ticketPayload(draft);
  const enabled = !!owner && !pending && error !== "supportUnavailable" && !!(draft ? payload : input.trim());
  const field = { ...pageType.body, color: tokens.foreground, backgroundColor: tokens.secondary,
    padding: 12, borderRadius: 12, minHeight: 48 };

  const submit = async () => {
    if (!enabled || !owner || lock.current || ticket) return;
    lock.current = true;
    setPending(true);
    setError(undefined);
    try {
      const headers = { "X-Outbox-Owner": owner };
      if (payload) {
        // A lost response must not create another ticket on retry.
        const id = requestId ?? uuid.v4();
        setRequestId(id);
        const receipt = ticketReceipt(await oms().http.post("/tickets", payload, {
          headers: { ...headers, "Idempotency-Key": id }, retry: false,
        }));
        if (!receipt) throw new Error("Missing ticket receipt");
        setTicket(receipt);
        haptics.success();
      } else {
        const messages: TicketTurn[] = [...turns, { role: "user", content: input.trim() }];
        const answer = ticketDraft(await oms().http.post("/tickets/draft", { messages: messages.slice(-12) }, {
          headers: { ...headers, "Idempotency-Key": uuid.v4() }, retry: false, timeoutMs: 40000,
        }));
        setTurns([...messages, { role: "assistant", content: answer.reply }]);
        setInput("");
        setDraft(answer.draft);
      }
    } catch (e) {
      if (isApiError(e) && e.status === 403) {
        setError("supportUnavailable");
      } else if (isApiError(e) && e.status === 429) {
        setRequestId(undefined);
        setError("ticketLimit");
      } else {
        setError(payload ? "ticketError" : "draftError");
      }
    } finally {
      lock.current = false;
      setPending(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: tokens.background, paddingTop: top }}>
      <PageHeader
        title={t(`${A}.support`)}
        leading={<GhostIconButton icon="chevron-left" accessibilityLabel={t(`${A}.backToChat`)}
          onPress={onClose} disabled={pending && !!draft} />}
      />
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: bottom + 12 }}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => { if (!draft || ticket) scroll.current?.scrollToEnd({ animated: true }); }}
      >
        <View style={{ marginTop: 16, paddingHorizontal: gutter, gap: 14 }}>
          {ticket ? (
            <>
              <Text accessibilityLiveRegion="polite" style={{ ...pageType.body, color: tokens.foreground }}>{t(`${A}.ticketSent`)}</Text>
              <TicketLink ticket={ticket} />
            </>
          ) : (
            <>
              <Text style={[pageType.body, { color: tokens.foreground }]}>{t(`${A}.ticketIntro`)}</Text>
              {turns.map((turn, i) => (
                <Text key={i} style={[pageType.body, { color: tokens.foreground },
                  turn.role === "user" && { alignSelf: "flex-end", maxWidth: "85%", backgroundColor: tokens.secondary, padding: 12, borderRadius: 16 }]}>
                  {turn.content}
                </Text>
              ))}
              {draft ? (
                <>
                  <Text style={[pageType.label, { color: tokens.mutedForeground }]}>{t(`${A}.reviewTicket`)}</Text>
                  <TextInput value={draft.subject} onChangeText={(subject) => setDraft({ ...draft, subject })}
                    accessibilityLabel={t(`${A}.ticketSubject`)} placeholder={t(`${A}.ticketSubject`)}
                    editable={!pending && !requestId} maxLength={200} style={field} />
                  <TextInput value={draft.body} onChangeText={(body) => setDraft({ ...draft, body })}
                    accessibilityLabel={t(`${A}.ticketMessage`)} placeholder={t(`${A}.ticketMessage`)}
                    editable={!pending && !requestId} maxLength={4000} multiline style={[field, { minHeight: 118, textAlignVertical: "top" }]} />
                </>
              ) : (
                <TextInput multiline maxLength={2000} value={input} onChangeText={setInput} editable={!pending}
                  accessibilityLabel={t(`${A}.ticketMessage`)} placeholder={t(`${A}.placeholder`)}
                  placeholderTextColor={tokens.mutedForeground} style={[field, { minHeight: 80, textAlignVertical: "top" }]} />
              )}
              {error || !owner ? <Text accessibilityRole="alert" style={[pageType.body, { color: tokens.foreground }]}>{t(`${A}.${error ?? "supportUnavailable"}`)}</Text> : null}
              {pending ? <MusicSignal working size={36} /> : (
                <Pressable accessibilityRole="button" disabled={!enabled} onPress={() => void submit()}
                  style={({ pressed }) => ({ minHeight: 48, justifyContent: "center", alignItems: "center",
                    borderRadius: 24, backgroundColor: tokens.primary, opacity: enabled && !pressed ? 1 : 0.55 })}>
                  <Text style={[pageType.body, { fontWeight: "600", color: tokens.primaryForeground }]}>
                    {t(requestId ? "native.common.tryAgain" : draft ? `${A}.submitTicket` : `${A}.continueTicket`)}
                  </Text>
                </Pressable>
              )}
              <TicketLink />
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
