/**
 * Config plugin do módulo local `oms-surfaces` (docs/ios-surfaces.md).
 *
 * Gera no prebuild, e SÓ quando a build as pede (opções vindas do
 * app.config.js, que lê OMS_IOS_WIDGETS / OMS_IOS_LIVE_ACTIVITY /
 * OMS_IOS_CARPLAY):
 *
 *  - widgets:      App Group nos entitlements da app, OmsAppGroupIdentifier
 *                  no Info.plist e a extensão com o widget "A tocar";
 *  - liveActivity: NSSupportsLiveActivities no Info.plist e a extensão com a
 *                  Live Activity da Jam;
 *  - carPlay:      com.apple.developer.carplay-audio e a cena
 *                  CPTemplateApplicationSceneSessionRoleApplication.
 *
 * Sem opções não toca em nada: o módulo nativo vai na mesma (é autolinked)
 * e cai em no-ops, por isso as builds normais ficam iguais.
 *
 * Só mexe no projecto GERADO (ios/), nunca em node_modules.
 */
const {
  createRunOncePlugin,
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} = require("expo/config-plugins");
const { needsExtension, normalizeSurfaceOptions } = require("./plugin/options");
const { addExtensionTarget, writeExtensionFiles } = require("./plugin/extension");
const { withCarPlayScene } = require("./plugin/carplay");

const APP_GROUPS = "com.apple.security.application-groups";
const CARPLAY_AUDIO = "com.apple.developer.carplay-audio";

const withSurfaceEntitlements = (config, options) =>
  withEntitlementsPlist(config, (cfg) => {
    const entitlements = cfg.modResults;
    if (options.widgets) {
      const groups = new Set(Array.isArray(entitlements[APP_GROUPS]) ? entitlements[APP_GROUPS] : []);
      groups.add(options.appGroup);
      entitlements[APP_GROUPS] = [...groups];
    }
    if (options.carPlay) entitlements[CARPLAY_AUDIO] = true;
    return cfg;
  });

const withSurfaceInfoPlist = (config, options) =>
  withInfoPlist(config, (cfg) => {
    if (options.liveActivity) cfg.modResults.NSSupportsLiveActivities = true;
    if (options.widgets) cfg.modResults.OmsAppGroupIdentifier = options.appGroup;
    return cfg;
  });

const withExtensionFiles = (config, options, files) =>
  withDangerousMod(config, [
    "ios",
    async (cfg) => {
      const written = writeExtensionFiles(
        cfg.modRequest.platformProjectRoot,
        options,
        cfg.name || "Música",
      );
      files.swift = written.swift;
      files.other = written.other;
      return cfg;
    },
  ]);

const withExtensionTarget = (config, options, files) =>
  withXcodeProject(config, (cfg) => {
    if (files.swift.length === 0) {
      throw new Error("oms-surfaces: os ficheiros da extensão não foram escritos antes do projecto");
    }
    addExtensionTarget(cfg.modResults, options, files, {
      marketingVersion: cfg.version || "1.0.0",
      buildNumber: cfg.ios?.buildNumber || "1",
    });
    return cfg;
  });

const withOmsSurfaces = (config, props = {}) => {
  const bundleIdentifier = config.ios?.bundleIdentifier;
  if (!bundleIdentifier) throw new Error("oms-surfaces: falta ios.bundleIdentifier");
  const options = normalizeSurfaceOptions(props, bundleIdentifier);

  if (options.widgets || options.carPlay) config = withSurfaceEntitlements(config, options);
  if (options.widgets || options.liveActivity) config = withSurfaceInfoPlist(config, options);
  if (options.carPlay) config = withCarPlayScene(config);

  if (needsExtension(options)) {
    // Os mods "dangerous" correm antes dos de projecto (expo/config-plugins:
    // dangerous primeiro), por isso os nomes já existem quando o alvo nasce.
    const files = { swift: [], other: [] };
    config = withExtensionFiles(config, options, files);
    config = withExtensionTarget(config, options, files);
  }
  return config;
};

module.exports = createRunOncePlugin(withOmsSurfaces, "oms-surfaces", "1.0.0");
