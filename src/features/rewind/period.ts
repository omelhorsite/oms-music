/** O fuso e o ano têm de ser do mesmo calendário na passagem de ano. */
export function rewindCalendar(now = new Date(), zone?: string) {
  try {
    const format = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric" });
    const timeZone = format.resolvedOptions().timeZone;
    const year = Number(format.format(now));
    if (timeZone && Number.isInteger(year)) return { year, timeZone };
  } catch {
    // Motores antigos sem a base de dados de fusos do Intl.
  }
  return { year: now.getUTCFullYear(), timeZone: "UTC" };
}

export const rewindPeriod = (year: number | null, timeZone: string) =>
  year === null ? ("all" as const) : { year, time_zone: timeZone };
