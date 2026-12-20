import { describe, expect, test } from "bun:test";
import type { Song } from "@/domain/song";
import type { Operation, SongStatus } from "../api";
import { buildRows, duplicateGroups, lyricsMarks, matchesProblem, metadataIssues, normalizeTitle, problemCounts } from "../model";

const song = (id: number, title: string, artist = "Artist", extra: Partial<Song> = {}): Song =>
  ({
    id,
    title,
    album: "Album",
    duration: 200,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    artwork_media_id: "a",
    compressed_artwork_media_id: null,
    artists: [{ id: 1, song_id: id, artist_id: 1, position: 0, role: "primary", name: artist, slug: artist }],
    ...extra,
  }) as unknown as Song;

describe("model", () => {
  test("lyrics marks are the Music's own work only", () => {
    expect(lyricsMarks("lrclib.net + sync pela voz + acerto pela voz")).toEqual(["voiceSync", "voiceRefine"]);
    expect(lyricsMarks("transcrição IA revista + acerto pela voz + editada à mão")).toEqual(["transcribed", "voiceRefine", "manual"]);
    expect(lyricsMarks(null)).toEqual([]);
  });

  test("duplicates ignore remaster tags and need close durations", () => {
    expect(normalizeTitle("Gosto de Ti (Remastered 2011)")).toBe("gosto de ti");
    const groups = duplicateGroups([
      song(1, "Gosto de Ti"),
      song(2, "Gosto de ti (Remastered)", "Artist", { duration: 203 }),
      song(3, "Gosto de Ti", "Artist", { duration: 300 }),
      song(4, "Gosto de Ti", "Other"),
    ]);
    expect(groups.get(1)).toBe(2);
    expect(groups.get(2)).toBe(2);
    expect(groups.has(3)).toBe(false);
    expect(groups.has(4)).toBe(false);
  });

  test("metadata issues", () => {
    expect(metadataIssues(song(1, "01 - track.mp3", "", { album: null, artwork_media_id: null }))).toEqual([
      "noArtist",
      "noAlbum",
      "noArtwork",
      "filenameTitle",
    ]);
    expect(metadataIssues(song(2, "Fine"))).toEqual([]);
  });

  test("problem filters over statuses and operations", () => {
    const statuses = new Map<number, SongStatus>(([
      [1, { id: 1, lyrics: {}, separation: {} }],
      [2, { id: 2, lyrics: { plain: true }, separation: { last: { id: "x", status: "failed" } } }],
      [3, { id: 3, lyrics: { plain: true, synced: true, words: 10, low_lines: 2 }, separation: { vocals: true, instrumental: true }, analysis: { status: "complete", version: 2, current: true } }],
    ] as [number, SongStatus][]));
    const ops = [{ id: "j", song_id: 3, stage: "refine", status: "processing" }] as unknown as Operation[];
    const rows = buildRows([song(1, "A"), song(2, "B"), song(3, "C")], statuses, ops);
    expect(rows.map((r) => r.lyrics)).toEqual(["none", "plain", "words"]);
    expect(rows.map((r) => r.stems)).toEqual(["none", "failed", "ready"]);
    expect(matchesProblem(rows[2], "lowConfidence")).toBe(true);
    expect(matchesProblem(rows[2], "running")).toBe(true);
    const counts = problemCounts(rows);
    expect(counts.all).toBe(3);
    expect(counts.noLyrics).toBe(1);
    expect(counts.unsynced).toBe(1);
    expect(counts.stemsFailed).toBe(1);
    expect(counts.noAnalysis).toBe(2);
  });
});
