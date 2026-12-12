import { describe, expect, test } from "bun:test";
import { rewindCalendar, rewindPeriod } from "../period";

describe("período do Rewind", () => {
  const now = new Date("2025-12-31T23:30:00Z");
  test("as duas contas vêem o ano civil no fuso de cada aparelho", () => {
    expect(rewindCalendar(now, "Europe/Lisbon")).toEqual({ year: 2025, timeZone: "Europe/Lisbon" });
    expect(rewindCalendar(now, "Asia/Tokyo")).toEqual({ year: 2026, timeZone: "Asia/Tokyo" });
  });

  test("um fuso indisponível usa o ano e os limites de UTC", () => {
    expect(rewindCalendar(now, "Invalid/Zone")).toEqual({ year: 2025, timeZone: "UTC" });
  });

  test("o histórico inteiro mantém o pedido antigo, o ano inclui o fuso", () => {
    expect(rewindPeriod(null, "Europe/Lisbon")).toBe("all");
    expect(rewindPeriod(2025, "Europe/Lisbon")).toEqual({ year: 2025, time_zone: "Europe/Lisbon" });
  });
});
