/**
 * Que superfícies do iOS uma build leva. Puro, para os testes e para o
 * app.config.js, que é quem lê o ambiente (como o OMS_PAID_TEAM).
 *
 * Cada uma pede uma capacidade que a conta Apple tem de dar:
 *  - OMS_IOS_WIDGETS=1        App Group (com.apple.security.application-groups)
 *                             na app e na extensão; perfil para a extensão.
 *  - OMS_IOS_LIVE_ACTIVITY=1  só a extensão (perfil para ela); sem App Group.
 *  - OMS_IOS_CARPLAY=1        com.apple.developer.carplay-audio, que a Apple
 *                             tem de aprovar à parte; perfil da app com ele.
 * Sem nenhuma, a build é a de sempre: nem alvo novo, nem entitlements.
 */

const DEFAULT_EXTENSION_NAME = "OmsMusicWidgets";

const on = (value) => value === "1" || value === "true";

/**
 * @param {Record<string, string | undefined>} env
 * @param {string} bundleIdentifier o ios.bundleIdentifier da app
 */
const surfaceOptionsFromEnv = (env, bundleIdentifier) => ({
  widgets: on(env.OMS_IOS_WIDGETS),
  liveActivity: on(env.OMS_IOS_LIVE_ACTIVITY),
  carPlay: on(env.OMS_IOS_CARPLAY),
  appGroup: (env.OMS_IOS_APP_GROUP || "").trim() || `group.${bundleIdentifier}`,
  extensionBundleIdentifier:
    (env.OMS_IOS_WIDGETS_BUNDLE_ID || "").trim() || `${bundleIdentifier}.widgets`,
});

/** Completa e valida o que chega ao plugin. */
const normalizeSurfaceOptions = (props, bundleIdentifier) => {
  const options = {
    widgets: !!props?.widgets,
    liveActivity: !!props?.liveActivity,
    carPlay: !!props?.carPlay,
    appGroup: props?.appGroup || `group.${bundleIdentifier}`,
    extensionBundleIdentifier: props?.extensionBundleIdentifier || `${bundleIdentifier}.widgets`,
    extensionName: props?.extensionName || DEFAULT_EXTENSION_NAME,
  };
  if (options.widgets && !/^group\.[A-Za-z0-9.-]+$/.test(options.appGroup)) {
    throw new Error(`oms-surfaces: App Group inválido: ${options.appGroup}`);
  }
  if (
    (options.widgets || options.liveActivity) &&
    !options.extensionBundleIdentifier.startsWith(`${bundleIdentifier}.`)
  ) {
    throw new Error(
      `oms-surfaces: o bundle da extensão (${options.extensionBundleIdentifier}) tem de começar por ${bundleIdentifier}.`,
    );
  }
  return options;
};

const needsExtension = (options) => options.widgets || options.liveActivity;

module.exports = {
  DEFAULT_EXTENSION_NAME,
  needsExtension,
  normalizeSurfaceOptions,
  surfaceOptionsFromEnv,
};
