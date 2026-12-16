import type { Decoded } from "./signal";
import type { SceneFamily } from "./protocol";

// The first shot sets the tone. The rest are possible cuts in the same world.
export const shots = {
  coast: ["cabo-da-roca", "mar-noite", "dunas", "lago", "chuva-vidro", "nuvens"],
  club: ["no-fim-do-baile", "vinil", "incenso", "janelas", "cortinas", "film"],
  dance: ["globo-de-espelhos", "pista", "focos", "lasers", "synthwave", "cassete"],
  drive: ["prensa", "metro", "autoestrada", "tesla", "limalha", "trovoada"],
} as const;
export type Mood = keyof typeof shots;
export const isCinema = (id: string) => Object.values(shots).some((row) => row[0] === id);

// Sample at most 256 points around the section, without scanning the track per frame.
export function direction(tags: string, family: SceneFamily, d: Decoded | null, time: number, bpm?: number | null): Mood {
  if (/fado|saudade|ambient|folk|ac[oú]stic|dream pop|indie folk/.test(tags)) return "coast";
  if (/jazz|piano|blues|soul|bossa|ballad|balada|lo-?fi|r&b/.test(tags)) return "club";
  if (/industrial|metal|techno|hardtek|punk|hardcore|rock|phonk/.test(tags) || family === "chaos") return "drive";
  if (/disco|dance|house|funk|groove|samba|reggaeton/.test(tags)) return "dance";
  const tempo = bpm || d?.bpm || 0;
  if (d?.env.length && d.fps > 0) {
    const start = Math.min(d.env.length - 1, Math.max(0, Math.floor(time * d.fps)));
    const end = Math.min(d.env.length, start + 12 * d.fps);
    const step = Math.max(1, Math.ceil((end - start) / 256));
    let n = 0, bass = 0, high = 0, energy = 0;
    for (let i = start; i < end; i += step) {
      energy += d.env[i];
      bass += d.bands[0]?.[i] ?? 0;
      high += d.bands[3]?.[i] ?? 0;
      n++;
    }
    const level = energy / (255 * n);
    let attacks = 0;
    for (const t of d.onsets) {
      if (t >= end / d.fps) break;
      if (t >= start / d.fps) attacks++;
    }
    const dense = attacks * d.fps > 3 * (end - start);
    if (level < 0.32 && !dense) return bass > high ? "club" : "coast";
    if (level > 0.62 && (tempo >= 150 || (dense && high > bass))) return "drive";
    if (level > 0.49 && (dense || tempo >= 108)) return "dance";
    if (family === "calm" || tempo < 95) return bass > high ? "club" : "coast";
  }
  if (family === "calm" || (tempo && tempo < 95)) return "coast";
  return tempo >= 150 ? "drive" : "dance";
}
