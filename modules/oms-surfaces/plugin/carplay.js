/**
 * A cena do CarPlay no Info.plist da app.
 *
 * plugins/withUISceneLifecycle.js (iOS 27) escreve o
 * UIApplicationSceneManifest INTEIRO no seu withInfoPlist. Como os mods do
 * mesmo tipo correm do último plugin registado para o primeiro, esse plugin
 * correria depois deste e apagava a cena do CarPlay. Por isso isto corre no
 * mod "finalized", depois de todos os outros, sobre o Info.plist já escrito,
 * e acrescenta a cena sem tocar na da janela.
 */
const fs = require("node:fs");
const path = require("node:path");
const plist = require("@expo/plist").default;
const { IOSConfig, withFinalizedMod } = require("expo/config-plugins");

const CARPLAY_ROLE = "CPTemplateApplicationSceneSessionRoleApplication";
/** @objc(OmsCarPlaySceneDelegate) em ios/OmsCarPlay.swift. */
const CARPLAY_DELEGATE = "OmsCarPlaySceneDelegate";

/** Puro: devolve o Info.plist com a cena do CarPlay acrescentada. */
const addCarPlayScene = (info) => {
  const manifest = { ...(info.UIApplicationSceneManifest ?? {}) };
  if (manifest.UIApplicationSupportsMultipleScenes === undefined) {
    manifest.UIApplicationSupportsMultipleScenes = false;
  }
  const configurations = { ...(manifest.UISceneConfigurations ?? {}) };
  configurations[CARPLAY_ROLE] = [
    {
      UISceneClassName: "CPTemplateApplicationScene",
      UISceneConfigurationName: "CarPlay",
      UISceneDelegateClassName: CARPLAY_DELEGATE,
    },
  ];
  manifest.UISceneConfigurations = configurations;
  return { ...info, UIApplicationSceneManifest: manifest };
};

const withCarPlayScene = (config) =>
  withFinalizedMod(config, [
    "ios",
    async (cfg) => {
      const infoPath = path.join(IOSConfig.Paths.getSourceRoot(cfg.modRequest.projectRoot), "Info.plist");
      const info = plist.parse(fs.readFileSync(infoPath, "utf8"));
      fs.writeFileSync(infoPath, plist.build(addCarPlayScene(info)));
      return cfg;
    },
  ]);

module.exports = { CARPLAY_DELEGATE, CARPLAY_ROLE, addCarPlayScene, withCarPlayScene };
