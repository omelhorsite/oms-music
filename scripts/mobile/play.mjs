// The caller supplies a short-lived access token from GitHub OIDC. This
// publisher deliberately has no production track or arbitrary URL option.
const root = "https://androidpublisher.googleapis.com";
const app = "/androidpublisher/v3/applications/pt.omelhorsite.music/edits";
const TRACKS = ["alpha", "internal"];

export async function publishPlay({ token, versionCode, aab, request = fetch, checkOnly = false }) {
  if (!token) throw new Error("Falta a autenticação temporária da Google Play.");
  if (!checkOnly && (!aab?.size || !/^[1-9]\d{0,9}$/.test(versionCode) || +versionCode > 2100000000)) {
    throw new Error("AAB ou versionCode inválido.");
  }
  async function call(method, path, body, upload = false) {
    const response = await request(root + (upload ? "/upload" : "") + app + path, {
      method, redirect: "error",
      headers: { Authorization: "Bearer " + token, "Content-Type": upload ? "application/octet-stream" : "application/json" },
      body: upload ? body : JSON.stringify(body),
    });
    if (!response.ok) {
      const details = await response.json().catch(() => null);
      throw new Error(`Google Play ${method} ${response.status} ${details?.error?.message ?? ""}`);
    }
    return response.status === 204 ? null : response.json();
  }

  const edit = await call("POST", "", {});
  const path = "/" + encodeURIComponent(edit.id);
  let committed = false;
  try {
    // Testes fechados (alpha) e internos (internal, para a família instalar
    // pela Play logo, sem revisão): a mesma build nas duas faixas.
    for (const name of TRACKS) {
      const track = await call("GET", path + "/tracks/" + name);
      if (track.track !== name) throw new Error("A faixa " + name + " não corresponde.");
      if (checkOnly) continue;
      const releases = track.releases ?? [];
      const codes = releases.flatMap((release) => release.versionCodes ?? []);
      if (codes.some((code) => +code >= +versionCode)) throw new Error("Já existe uma build igual ou mais recente em " + name + ".");
      if (releases.some((release) => release.status !== "completed")) {
        throw new Error("Há um lançamento em curso na faixa " + name + ". Mantive-o intacto.");
      }
    }
    if (checkOnly) return "Acesso às faixas " + TRACKS.join(" e ") + " confirmado.";
    const bundle = await call("POST", path + "/bundles?uploadType=media", aab, true);
    if (String(bundle.versionCode) !== String(versionCode)) throw new Error("A Google recebeu um versionCode diferente.");
    for (const name of TRACKS) {
      await call("PUT", path + "/tracks/" + name, {
        track: name, releases: [{ status: "completed", versionCodes: [String(versionCode)] }],
      });
    }
    await call("POST", path + ":validate");
    await call("POST", path + ":commit");
    committed = true;
    return "Google Play aceitou a build " + versionCode + " em testes fechados e internos";
  } finally {
    if (!committed) await call("DELETE", path).catch(() => console.warn("Não foi possível descartar a edição temporária."));
  }
}

if (import.meta.main) {
  const { PLAY_TOKEN: token, VERSION_CODE: versionCode, OUT } = process.env;
  const checkOnly = process.argv[2] === "--check";
  if (!checkOnly && process.argv[2] !== "--publish") throw new Error("Indica --check ou --publish");
  console.log(await publishPlay({ token, versionCode, checkOnly,
    aab: checkOnly ? null : Bun.file(OUT + "/oms-music-play-" + versionCode + ".aab") }));
}
