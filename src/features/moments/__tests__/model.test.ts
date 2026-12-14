import { describe, expect, it } from "bun:test";
import { routeForDeepLinkUrl } from "@/features/shell/deepLinkRoute";
import { parseDeepLink } from "@/lib/deepLinks";
import { makeSong } from "@/player/__tests__/fakes";
import {
  inBounds, isLibrarySong, lineRange, makeMoment, matchCandidate, playableRange, readPassage, rehearsalVoice,
  sameRecording, sections, shareUrl,
} from "../model";

const song = makeSong(3, { title: "Lá + cá? A&B #2", isrc: "PTABC0123456", artist_names: ["Björk"] });
const moment = makeMoment(song, 200, { start: 72.25, end: 100 });

describe("momentos", () => {
  it("lê milissegundos, ordena limites e preserva o fim da gravação", () => {
    expect(sections(undefined, 20)).toEqual([]);
    expect(sections([{ t: 6000 }, { t: NaN }, { t: -1 }, { t: 0 }, { t: 6000 }, { t: 20000 }], 20))
      .toEqual([{ start: 0, end: 6 }, { start: 6, end: 20 }]);
  });

  it("aceita um instante sem análise e rejeita intervalos vazios ou fora da faixa", () => {
    expect(inBounds({ start: 0, end: null }, 200)).toBe(true);
    for (const range of [{ start: 200, end: null }, { start: 0, end: 0.1 }, { start: 1, end: 201 }]) {
      expect(inBounds(range, 200)).toBe(false);
    }
  });

  it("não inventa o fim de um intervalo se a nova gravação for mais curta", () => {
    expect(playableRange(moment, 90, false)).toEqual({ start: 72.25, end: null });
    expect(playableRange(moment, 90, true)).toBeNull();
    expect(playableRange(moment, 70, false)).toBeNull();
  });

  it("pede confirmação quando muda o áudio, até com o mesmo ISRC e duração", () => {
    expect(sameRecording(moment, song)).toBe(true);
    expect(sameRecording(moment, { ...song, audio_media_id: "new" })).toBe(false);
    expect(sameRecording(moment, { ...song, duration: 218 })).toBe(false);
  });

  it("links web e nativos descrevem uma passagem sem incluir ids privados, áudio ou credenciais", () => {
    const url = shareUrl(makeMoment({ ...song, source_url: "secret", artwork_media_id: "private-art" }, 200, moment));
    const decoded = decodeURIComponent(url);
    for (const key of ["private-art", "secret", "user-1", "audio-3", "compressed-3"]) {
      expect(decoded).not.toContain(key);
    }
    const target = parseDeepLink(url);
    if (target?.kind !== "moments") throw new Error("moments");
    expect(readPassage(target.passage)).toEqual({
      title: song.title, artist: "Björk", duration: 200, isrc: song.isrc, start: 72.25, end: 100,
    });
    expect(routeForDeepLinkUrl(url)).toBe("/(main)/(tabs)/(home)/moments?passage=" + encodeURIComponent(target.passage!));
    expect(routeForDeepLinkUrl(shareUrl(moment, true))).toBe(routeForDeepLinkUrl(url));
    expect(routeForDeepLinkUrl("omsmusic://moments")).toBe("/(main)/(tabs)/(home)/moments");
  });

  it("só a biblioteca da conta ativa pode dar acesso ao áudio", () => {
    expect(isLibrarySong(song, song.user_id)).toBe(true);
    expect(isLibrarySong(song, null)).toBe(false);
    expect(isLibrarySong(song, "different")).toBe(false);
    expect(isLibrarySong({ ...song, jam_song: true }, song.user_id)).toBe(false);
    expect(isLibrarySong({ ...song, audio_url: "https://example.test/a" }, song.user_id)).toBe(false);
    const passage = readPassage(new URL(shareUrl(moment)).searchParams.get("passage"))!;
    expect(sameRecording(passage, song)).toBe(true);
    expect(sameRecording(passage, { ...song, isrc: null })).toBe(false);
    expect(sameRecording(passage, { ...song, duration: 245 })).toBe(false);
    expect(matchCandidate(passage, { ...song, title: song.title + " (live)", isrc: "other" })).toBe(true);
  });

  it("descarta links truncados, campos extra e tempos inválidos", () => {
    for (const value of ["", "[]", "{}", "x".repeat(2200), ["foo"], '["A","B",200,null,-3,null]',
      '["A","B",200,null,0,45,"https://a"]', '["A","B",200,null,"1",45]']) {
      expect(readPassage(value)).toBeNull();
    }
  });
});

describe("ensaio", () => {
  const lines = [{ time: 4 }, { time: 8 }, { time: 8 }, { time: 12 }];
  it("aceita a ordem inversa, linhas coincidentes e uma passagem até ao fim", () => {
    expect(lineRange(lines, 1, 0, 15)).toEqual({ start: 4, end: 12 });
    expect(lineRange(lines, 1, 1, 15)).toEqual({ start: 8, end: 12 });
    expect(lineRange(lines, 3, 3, 15)).toEqual({ start: 12, end: 15 });
    expect(lineRange(lines, 0, 3, 10)).toBeNull();
    expect(lineRange([], 0, 1, 15)).toBeNull();
  });
  it("reduz a voz só quando o instrumental está acessível", () => {
    expect([0, 1, 2, 3].map((p) => rehearsalVoice(p, true, true))).toEqual([1, 0.5, 0, 0]);
    expect([0, 1].map((p) => rehearsalVoice(p, false, true))).toEqual([1, 0]);
    expect(rehearsalVoice(20, true, false)).toBe(1);
  });
});
