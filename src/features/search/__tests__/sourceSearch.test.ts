import { describe, expect, it } from "bun:test";
import SourceSearch from "../SourceSearch";
import { following, hitsFor, importPayload, searchHref, type Hit } from "../sourceSearchModel.web";

const video: Hit = {
  kind: "track", source: "youtube", source_id: "abcdefghijk", title: "Fan upload", artist: "Canal", source_url: "https://youtu.be/abcdefghijk",
  duration_ms: 123000, artwork_url: "https://i.ytimg.com/thumb.jpg",
};
const song: Hit = {
  kind: "track", source: "spotify", source_id: "sp", title: "Faixa", artist: "Banda", album: "Disco",
  source_url: "https://open.spotify.com/track/sp", isrc: "PT123", artwork_url: "https://i.scdn.co/image",
};

describe("escolha da origem na pesquisa", () => {
  it("não acrescenta ações externas à app nativa", () => {
    expect(SourceSearch({ term: "Banda" })).toBeNull();
  });
  it("só apresenta faixas da origem escolhida e com os campos necessários", () => {
    const tracks = [song, video, { ...song, artist: "" }, { ...video, source_id: "PL123" },
      { ...video, kind: "playlist" }, { ...song, kind: "episode" }];
    expect(hitsFor("youtube", tracks)).toEqual([video]);
    expect(hitsFor("spotify", tracks)).toEqual([song]);
  });
  it("o canal e o título de um vídeo são apenas pistas, a miniatura não se importa", () => {
    expect(importPayload(video)).toEqual({
      source_provider: "youtube", source_id: "abcdefghijk", source_url: "https://www.youtube.com/watch?v=abcdefghijk",
      search_title: "Fan upload", search_artist: "Canal", expected_duration_s: 123,
    });
  });
  it("conserva os créditos e a edição de catálogo", () => {
    expect(importPayload(song)).toEqual({
      source_provider: "spotify", source_id: "sp", override_artist: "Banda", override_title: "Faixa",
      override_album: "Disco", isrc: "PT123", artwork_url: song.artwork_url,
      search_title: "Faixa", search_artist: "Banda", search_album: "Disco", expected_duration_s: undefined,
    });
  });
  it("não deixa o termo trocar a origem ou alterar o destino", () => {
    const query = "Álbum 坂本 &source=spotify&song=42#x";
    const url = new URL(searchHref("youtube", query));
    expect(url.origin).toBe("https://import.omelhorsite.pt");
    expect(url.searchParams.get("q")).toBe(query);
    expect(url.searchParams.getAll("source")).toEqual(["youtube"]);
    expect(url.searchParams.get("song")).toBeNull();
  });
  it("só acompanha pedidos ativos até à revisão ou ao fim", () => {
    expect(following()).toBe(false);
    for (const state of ["pending", "processing"]) expect(following({ id: 1, state })).toBe(true);
    for (const state of ["review", "complete", "failed", "dismissed", "cancelled"]) {
      expect(following({ id: 1, state })).toBe(false);
    }
  });
});
