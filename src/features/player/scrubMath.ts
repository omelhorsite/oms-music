/** A bolha fica toda dentro da barra, incluindo nos extremos da faixa. */
export function scrubLeft(fraction: number, track: number, bubble: number) {
  return Math.max(0, Math.min(track - bubble, fraction * track - bubble / 2));
}

/** Pontos por milissegundo. Limita o efeito num salto brusco ou em eventos coalescidos. */
export function scrubTilt(distance: number, elapsedMs: number) {
  if (elapsedMs <= 0 || elapsedMs > 120) return 0;
  return Math.max(-11, Math.min(11, distance * 10 / elapsedMs));
}
