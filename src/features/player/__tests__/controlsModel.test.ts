/**
 * A barra do leitor com nomes (auditoria 2026-12-12, melhoria 09): o
 * karaoke nunca é um botão morto, a Jam fica à vista durante uma sessão e o
 * modo aberto pelo «Mais» tem sempre por onde sair.
 */
import { describe, expect, it } from "bun:test";
import {
  karaokeAvailability,
  karaokeTarget,
  modeBarSlots,
  moreItems,
} from "../controlsModel";

const withStems = { vocals_media_id: "v", instrumental_media_id: "i" };

describe("karaokeAvailability", () => {
  it("separa pronto, a preparar e impossível", () => {
    expect(karaokeAvailability(withStems)).toBe("ready");
    expect(karaokeAvailability({ vocals_media_id: "v" })).toBe("needsStems");
    expect(karaokeAvailability({})).toBe("needsStems");
    expect(karaokeAvailability({ ...withStems, jam_song: {} })).toBe("unavailable");
    expect(karaokeAvailability({ dj_clip: true })).toBe("unavailable");
    expect(karaokeAvailability(null)).toBe("unavailable");
  });

  it("sem stems leva à separação, com stems ao karaoke, aceso volta à capa", () => {
    expect(karaokeTarget("artwork", "ready")).toBe("karaoke");
    expect(karaokeTarget("lyrics", "needsStems")).toBe("settings");
    expect(karaokeTarget("queue", "unavailable")).toBeNull();
    expect(karaokeTarget("karaoke", "unavailable")).toBe("artwork");
  });
});

describe("modeBarSlots", () => {
  it("a Jam só ocupa lugar com sessão ou com o modo aceso", () => {
    expect(modeBarSlots("artwork", false).showJam).toBe(false);
    expect(modeBarSlots("artwork", true).showJam).toBe(true);
    expect(modeBarSlots("jam", false).showJam).toBe(true);
  });

  it("o modo aberto pelo «Mais» ganha lugar enquanto está aceso", () => {
    expect(modeBarSlots("karaoke", false).activeOverflow).toBe("karaoke");
    expect(modeBarSlots("settings", false).activeOverflow).toBe("settings");
    expect(modeBarSlots("lyrics", false).activeOverflow).toBeNull();
  });
});

describe("moreItems", () => {
  const ids = (items: ReturnType<typeof moreItems>) => items.map((i) => i.id);

  it("na capa: karaoke, jam, visualizador e áudio", () => {
    expect(ids(moreItems("artwork", false, "ready"))).toEqual([
      "karaoke",
      "jam",
      "visualizer",
      "settings",
    ]);
  });

  it("noutra vista oferece voltar à capa; a Jam sai do menu durante uma sessão", () => {
    expect(ids(moreItems("lyrics", true, "ready"))).toEqual([
      "cover",
      "karaoke",
      "visualizer",
      "settings",
    ]);
  });

  it("o karaoke diz o que vai acontecer", () => {
    const ready = moreItems("artwork", false, "ready")[0]!;
    expect(ready.labelKey).toBe("native.player.karaokeSing");
    expect(ready.disabled).toBe(false);
    const prepare = moreItems("artwork", false, "needsStems")[0]!;
    expect(prepare.labelKey).toBe("native.player.karaokePrepare");
    expect(prepare.hintKey).toBe("native.player.karaokePrepareHint");
    expect(prepare.disabled).toBe(false);
    const none = moreItems("artwork", false, "unavailable")[0]!;
    expect(none.labelKey).toBe("native.player.karaokeUnavailable");
    expect(none.disabled).toBe(true);
    // Aceso, continua a ser a saída mesmo numa música sem stems.
    const lit = moreItems("karaoke", false, "unavailable").find((i) => i.id === "karaoke")!;
    expect(lit.disabled).toBe(false);
    expect(lit.active).toBe(true);
  });
});
