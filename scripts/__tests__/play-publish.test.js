import { expect, test } from "bun:test";
import { publishPlay } from "../mobile/play.mjs";

function run({ releases = [], received = 31000001, fail, checkOnly = false } = {}) {
  const calls = [];
  const request = async (url, { method, body }) => {
    const path = new URL(url).pathname.split("/edits")[1];
    calls.push([method, path, body]);
    if (fail === path) return Response.json({ error: { message: "denied" } }, { status: 403 });
    const track = path.match(/tracks\/(\w+)$/)?.[1];
    return Response.json(path === "" ? { id: "123" } : track ? { track, releases } : { versionCode: received });
  };
  return { calls, result: publishPlay({ request, token: "test", versionCode: "31000001", aab: new Blob(["test"]), checkOnly }) };
}

test("a verificação da Play não envia nem guarda a edição", async () => {
  const { calls, result } = run({ checkOnly: true });
  await result;
  expect(calls.map(([method]) => method)).toEqual(["POST", "GET", "GET", "DELETE"]);
});

test("valida e publica só o AAB esperado nas faixas fechada e interna", async () => {
  const { calls, result } = run();
  await result;
  expect(calls.map(([, path]) => path)).toEqual(["", "/123/tracks/alpha", "/123/tracks/internal", "/123/bundles",
    "/123/tracks/alpha", "/123/tracks/internal", "/123:validate", "/123:commit"]);
  expect(JSON.parse(calls[4][2])).toEqual({ track: "alpha", releases: [{ status: "completed", versionCodes: ["31000001"] }] });
  expect(JSON.parse(calls[5][2])).toEqual({ track: "internal", releases: [{ status: "completed", versionCodes: ["31000001"] }] });
});

for (const options of [{ received: 42 }, { releases: [{ status: "draft" }] },
  { releases: [{ status: "completed", versionCodes: ["31000002"] }] }, { fail: "/123:validate" }]) {
  test("descarta sem publicar " + JSON.stringify(options), async () => {
    const { calls, result } = run(options);
    await expect(result).rejects.toThrow();
    expect(calls.at(-1)[0]).toBe("DELETE");
    expect(calls.some(([, path]) => path.endsWith(":commit"))).toBe(false);
  });
}
