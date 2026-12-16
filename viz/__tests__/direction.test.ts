import { expect, test } from "bun:test";
import { direction, isCinema, shots } from "../direction";
import { ScenePicker, type PickContext } from "../selector";
import { SCENES } from "../scenes/_registry";

const catalog = SCENES.map(({ meta }) => meta);
const context: PickContext = { selection: "cinema", family: "calm", favorites: [], banned: [], tier: 2, opening: true };

test("a primeira imagem acompanha o estilo e invalida um plano preparado para outra música", () => {
  for (const [tags, id] of [
    ["fado", "cabo-da-roca"], ["jazz", "no-fim-do-baile"],
    ["house", "globo-de-espelhos"], ["industrial", "prensa"],
  ]) {
    const p = new ScenePicker(catalog);
    p.peek({ ...context, mood: "drive" });
    const mood = direction(tags, "retro", null, 0);
    expect(p.next({ ...context, mood, selection: "style", family: "retro" })).toBe(id);
    expect(isCinema(id)).toBe(true);
  }
});

test("sem etiquetas a instrumentação, o andamento e a secção orientam os planos", () => {
  const d = {
    env: Uint8Array.from({ length: 240 }, (_, i) => i < 120 ? 60 : 195),
    bands: [new Uint8Array(240).fill(100), new Uint8Array(), new Uint8Array(), new Uint8Array(240).fill(40)],
    beats: new Float64Array(), onsets: new Float64Array(), bpm: 122, fps: 10, sections: [],
  };
  expect(direction("", "retro", d, 0)).toBe("club");
  expect(direction("", "retro", d, 12)).toBe("dance");
  d.bands[3].fill(200);
  expect(direction("", "retro", d, 0)).toBe("coast");
  expect(direction("", "retro", d, 12, 176)).toBe("drive");
  expect(direction("", "retro", { ...d, onsets: Float64Array.from({ length: 48 }, (_, i) => 12 + i / 4) }, 12)).toBe("drive");
});

test("o modo cinema respeita a exclusão, a capacidade e o histórico", () => {
  const picker = new ScenePicker(catalog);
  const ids = Object.values(shots).map((s) => s[0]);
  const banned = [ids[0]];
  const ctx = { ...context, banned };
  const rotation = Array.from({ length: 3 }, () => picker.next(ctx));
  expect(rotation.sort()).toEqual(ids.slice(1).sort());
  expect(picker.pool({ ...context, banned: ids.slice(1) }).map((m) => m.id)).toEqual([ids[0]]);
  expect(picker.pool({ ...context, tier: 1 }).every((m) => m.cost === 1)).toBe(true);
  expect(picker.pool({ ...context, banned: ids }).some((m) => isCinema(m.id))).toBe(false);
});

test("as mudanças automáticas preservam o ambiente e o gesto manual percorre as quatro cenas", () => {
  const picker = new ScenePicker(catalog);
  const calm = { ...context, mood: "club" as const };
  expect(picker.pool(calm).map((m) => m.id).sort()).toEqual(["cabo-da-roca", "no-fim-do-baile"]);
  expect(picker.pool({ ...calm, mood: "dance" }).map((m) => m.id).sort()).toEqual(["globo-de-espelhos", "prensa"]);
  expect(picker.pool({ ...calm, manual: true })).toHaveLength(4);
});
