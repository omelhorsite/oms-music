import type { Locale } from "@/i18n";
import type { AssistantTicket as Ticket } from "@/api/queries/assistantChats";

export type TicketTurn = { role: "user" | "assistant"; content: string };
export type TicketDraft = { subject: string; body: string };

// Only the server receipt can produce a link. Never interpret a number or a
// URL in the assistant's free text as a ticket.
export function ticketReceipt(value: unknown): Ticket | undefined {
  const ticket = value as Partial<Ticket> | null;
  if (typeof ticket?.id !== "number" || !Number.isSafeInteger(ticket.id) || ticket.id < 1 ||
    typeof ticket.subject !== "string" || !ticket.subject.trim()) return;
  return { id: ticket.id, subject: ticket.subject.trim() };
}

export const ticketsUrl = (locale: Locale, ticket?: Ticket) =>
  `https://omelhorsite.pt/${locale}/tickets${ticket ? `?id=${ticket.id}` : ""}`;

export function ticketDraft(value: unknown): { reply: string; draft?: TicketDraft } {
  const answer = value as Partial<TicketDraft & { ready: boolean; reply: string }> | null;
  if (typeof answer?.reply !== "string" || !answer.reply.trim()) throw new Error("Missing draft response");
  if (answer.ready !== true) return { reply: answer.reply };
  if (typeof answer.subject !== "string" || typeof answer.body !== "string" ||
    !answer.subject.trim() || !answer.body.trim()) throw new Error("Incomplete draft");
  return { reply: answer.reply, draft: { subject: answer.subject.trim(), body: answer.body.trim() } };
}

// The first message is a separate record. Reject oversized text here because
// the server can accept the ticket and drop that message.
export function ticketPayload(draft: TicketDraft) {
  const subject = draft.subject.trim();
  const content = draft.body.trim();
  if (!subject || !content || subject.length > 200 || content.length > 4000) return null;
  return { subject, initial_message: content, category: "music", context: { source: "music_assistant" } };
}
