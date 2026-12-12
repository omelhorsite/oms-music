import { expect, test } from "bun:test";
import { ticketDraft, ticketPayload, ticketReceipt, ticketsUrl } from "../tickets";

test("the assistant can ask a follow-up without preparing a submission", () => {
  expect(ticketDraft({ reply: "Em que aparelho?", ready: false, subject: "x", body: "y" }))
    .toEqual({ reply: "Em que aparelho?" });
  expect(() => ticketDraft({ unavailable: true })).toThrow();
  expect(() => ticketDraft({ reply: "Confirma", ready: true, subject: "x" })).toThrow();
});

test("only the user's final edits are sent, with no music chat history or arbitrary fields", () => {
  const { draft } = ticketDraft({ ready: true, reply: "Revê", subject: "Lento", body: "A tela bloqueia", status: "closed" });
  expect(ticketPayload({ ...draft!, body: "  A fila bloqueia ao arrastar.  " })).toEqual({
    subject: "Lento", initial_message: "A fila bloqueia ao arrastar.", category: "music", context: { source: "music_assistant" },
  });
});

test("a missing or oversized first message cannot leave an empty ticket", () => {
  const make = (subject: string, body: string) => ticketPayload({ subject, body });
  expect(make("  ", "Texto")).toBeNull();
  expect(make("Assunto", "  ")).toBeNull();
  expect(make("A".repeat(201), "Texto")).toBeNull();
  expect(make("Assunto", "A".repeat(4001))).toBeNull();
  expect(make("A".repeat(200), "A".repeat(4000))).not.toBeNull();
});

test("only a real receipt yields a link to the matching OMS conversation", () => {
  for (const value of [null, {}, "Ticket #49", { id: "../", subject: "x" }, { id: -1, subject: "x" }, { id: 1.1, subject: "x" }]) {
    expect(ticketReceipt(value)).toBeUndefined();
  }
  const ticket = ticketReceipt({ id: 49, subject: "Leitor", url: "https://example.com" });
  expect(ticketsUrl("pt", ticket)).toBe("https://omelhorsite.pt/pt/tickets?id=49");
  expect(ticketsUrl("lv")).toBe("https://omelhorsite.pt/lv/tickets");
});
