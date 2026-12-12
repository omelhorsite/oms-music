// The caller supplies a short-lived access token from GitHub OIDC. This
// publisher deliberately has no production track or arbitrary URL option.
const root = "https://androidpublisher.googleapis.com";
const app = "/androidpublisher/v3/applications/pt.omelhorsite.music/edits";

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
    const track = await call("GET", path + "/tracks/alpha");
    if (track.track !== "alpha") throw new Error("A faixa de testes fechados não corresponde.");
    const releases = track.releases ?? [];
    if (checkOnly) return "Acesso à faixa alpha confirmado.";
    const codes = releases.flatMap((release) => release.versionCodes ?? []);
    if (codes.some((code) => +code >= +versionCode)) throw new Error("Já existe uma build igual ou mais recente.");
    if (releases.some((release) => release.status !== "completed")) {
      throw new Error("Há um lançamento em curso na faixa alpha. Mantive-o intacto.");
    }
    const bundle = await call("POST", path + "/bundles?uploadType=media", aab, true);
    if (String(bundle.versionCode) !== String(versionCode)) throw new Error("A Google recebeu um versionCode diferente.");
    await call("PUT", path + "/tracks/alpha", {
      track: "alpha", releases: [{ status: "completed", versionCodes: [String(versionCode)] }],
    });
    await call("POST", path + ":validate");
    await call("POST", path + ":commit");
    committed = true;
    return "Google Play aceitou o envio para testes fechados da build " + versionCode;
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
