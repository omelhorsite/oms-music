/**
 * A extensão WidgetKit: ficheiros (Info.plist, entitlements, Swift) e o alvo
 * no projecto Xcode. Puro sobre o objecto do pacote `xcode`, para se poder
 * testar sem prebuild.
 */
const fs = require("node:fs");
const path = require("node:path");

const MODULE_ROOT = path.dirname(require.resolve("../app.plugin.js"));
/** Fonte única do modelo partilhado (também compilado no pod). */
const SHARED_SWIFT = [path.join(MODULE_ROOT, "ios", "Shared", "OmsSurfacesShared.swift")];
const EXTENSION_SWIFT_DIR = path.join(MODULE_ROOT, "targets", "widgets");

const extensionSwiftSources = () => [
  ...SHARED_SWIFT,
  ...fs
    .readdirSync(EXTENSION_SWIFT_DIR)
    .filter((name) => name.endsWith(".swift"))
    .sort()
    .map((name) => path.join(EXTENSION_SWIFT_DIR, name)),
];

const xmlEscape = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const extensionInfoPlist = ({ displayName, appGroup, widgets }) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<!-- Gerado por modules/oms-surfaces/app.plugin.js - não editar à mão. -->
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>$(DEVELOPMENT_LANGUAGE)</string>
  <key>CFBundleDisplayName</key>
  <string>${xmlEscape(displayName)}</string>
  <key>CFBundleExecutable</key>
  <string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key>
  <string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key>
  <string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
  <key>CFBundleShortVersionString</key>
  <string>$(MARKETING_VERSION)</string>
  <key>CFBundleVersion</key>
  <string>$(CURRENT_PROJECT_VERSION)</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.widgetkit-extension</string>
  </dict>${
    widgets
      ? `
  <key>OmsAppGroupIdentifier</key>
  <string>${xmlEscape(appGroup)}</string>`
      : ""
  }
</dict>
</plist>
`;

const extensionEntitlements = ({ appGroup }) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<!-- Gerado por modules/oms-surfaces/app.plugin.js - não editar à mão. -->
<plist version="1.0">
<dict>
  <key>com.apple.security.application-groups</key>
  <array>
    <string>${xmlEscape(appGroup)}</string>
  </array>
</dict>
</plist>
`;

/** Escreve a pasta da extensão dentro de ios/. Devolve os nomes dos ficheiros. */
const writeExtensionFiles = (iosRoot, options, displayName) => {
  const dir = path.join(iosRoot, options.extensionName);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const swift = [];
  for (const source of extensionSwiftSources()) {
    const name = path.basename(source);
    fs.copyFileSync(source, path.join(dir, name));
    swift.push(name);
  }
  fs.writeFileSync(
    path.join(dir, "Info.plist"),
    extensionInfoPlist({ displayName, appGroup: options.appGroup, widgets: options.widgets }),
  );
  const other = ["Info.plist"];
  if (options.widgets) {
    const entitlements = `${options.extensionName}.entitlements`;
    fs.writeFileSync(path.join(dir, entitlements), extensionEntitlements(options));
    other.push(entitlements);
  }
  return { swift, other };
};

// ---------------------------------------------------------------------------
// Projecto Xcode
// ---------------------------------------------------------------------------

const quote = (value) => (/^[A-Za-z0-9_./$()-]+$/.test(value) ? value : `"${value}"`);
const unquote = (value) => (typeof value === "string" ? value.replace(/^"(.*)"$/, "$1") : value);

const fileTypeFor = (name) => {
  if (name.endsWith(".swift")) return "sourcecode.swift";
  if (name.endsWith(".plist")) return "text.plist.xml";
  if (name.endsWith(".entitlements")) return "text.plist.entitlements";
  return "text";
};

const addFileReference = (project, name) => {
  const objects = project.hash.project.objects;
  const uuid = project.generateUuid();
  objects.PBXFileReference[uuid] = {
    isa: "PBXFileReference",
    lastKnownFileType: fileTypeFor(name),
    path: quote(name),
    sourceTree: '"<group>"',
  };
  objects.PBXFileReference[`${uuid}_comment`] = name;
  return uuid;
};

const addBuildFile = (project, fileRef, name, phaseName) => {
  const objects = project.hash.project.objects;
  const uuid = project.generateUuid();
  objects.PBXBuildFile[uuid] = { isa: "PBXBuildFile", fileRef, fileRef_comment: name };
  objects.PBXBuildFile[`${uuid}_comment`] = `${name} in ${phaseName}`;
  return { value: uuid, comment: `${name} in ${phaseName}` };
};

const mainAppTarget = (project) => {
  const targets = project.pbxNativeTargetSection();
  for (const [uuid, target] of Object.entries(targets)) {
    if (uuid.endsWith("_comment")) continue;
    if (unquote(target.productType) === "com.apple.product-type.application") return { uuid, target };
  }
  throw new Error("oms-surfaces: o projecto não tem alvo de app");
};

const buildSettingsOf = (project, configurationListUuid) => {
  const lists = project.pbxXCConfigurationList();
  const configs = project.pbxXCBuildConfigurationSection();
  const list = lists[configurationListUuid];
  return (list?.buildConfigurations ?? []).map(({ value }) => configs[value]).filter(Boolean);
};

const hasTarget = (project, name) =>
  Object.entries(project.pbxNativeTargetSection()).some(
    ([uuid, target]) => !uuid.endsWith("_comment") && unquote(target.name) === name,
  );

/**
 * Acrescenta o alvo da extensão (idempotente: se já existe, não mexe) e
 * embute o .appex na app.
 *
 * @param project objeto do pacote `xcode` (cfg.modResults do withXcodeProject)
 * @param options normalizeSurfaceOptions(...)
 * @param files   { swift: string[], other: string[] } de writeExtensionFiles
 * @param versions { marketingVersion, buildNumber }
 */
const addExtensionTarget = (project, options, files, versions) => {
  const name = options.extensionName;
  if (hasTarget(project, name)) return false;
  const objects = project.hash.project.objects;
  const app = mainAppTarget(project);
  const appSettings = buildSettingsOf(project, app.target.buildConfigurationList);
  const appRelease = appSettings.find((c) => unquote(c.name) === "Release")?.buildSettings ?? {};
  const deploymentTarget = unquote(appRelease.IPHONEOS_DEPLOYMENT_TARGET) || "16.4";
  const developmentTeam = unquote(appRelease.DEVELOPMENT_TEAM);

  // O pacote `xcode` cria o alvo, o produto, a dependência e uma fase "Copy
  // Files" (plugins) no PRIMEIRO alvo. Confirmamos abaixo que essa fase é da
  // app e lhe damos o nome que o Xcode usa.
  // Sem estas secções o addTargetDependency não faz nada (calado) e a app
  // não dependia da extensão: o Xcode podia embutir um .appex por construir.
  objects.PBXTargetDependency = objects.PBXTargetDependency ?? {};
  objects.PBXContainerItemProxy = objects.PBXContainerItemProxy ?? {};
  const target = project.addTarget(name, "app_extension", name, options.extensionBundleIdentifier);

  // O produto vem com campos "undefined" que o Xcode lê como texto.
  const product = objects.PBXFileReference[target.pbxNativeTarget.productReference];
  for (const key of Object.keys(product)) {
    if (product[key] === undefined || product[key] === "undefined") delete product[key];
  }

  const conditions = [
    options.widgets ? "OMS_WIDGETS_HOME" : null,
    options.liveActivity ? "OMS_LIVE_ACTIVITY" : null,
  ].filter(Boolean);

  for (const config of buildSettingsOf(project, target.pbxNativeTarget.buildConfigurationList)) {
    const debug = unquote(config.name) === "Debug";
    const settings = {
      APPLICATION_EXTENSION_API_ONLY: "YES",
      CLANG_ENABLE_MODULES: "YES",
      CODE_SIGN_STYLE: "Automatic",
      CURRENT_PROJECT_VERSION: quote(String(versions.buildNumber)),
      DEBUG_INFORMATION_FORMAT: debug ? "dwarf" : '"dwarf-with-dsym"',
      GENERATE_INFOPLIST_FILE: "NO",
      INFOPLIST_FILE: `${name}/Info.plist`,
      IPHONEOS_DEPLOYMENT_TARGET: deploymentTarget,
      LD_RUNPATH_SEARCH_PATHS:
        '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
      MARKETING_VERSION: quote(String(versions.marketingVersion)),
      PRODUCT_BUNDLE_IDENTIFIER: options.extensionBundleIdentifier,
      PRODUCT_NAME: '"$(TARGET_NAME)"',
      SDKROOT: "iphoneos",
      SKIP_INSTALL: "YES",
      SWIFT_ACTIVE_COMPILATION_CONDITIONS: `"${[debug ? "DEBUG" : null, ...conditions, "$(inherited)"]
        .filter(Boolean)
        .join(" ")}"`,
      SWIFT_EMIT_LOC_STRINGS: "YES",
      SWIFT_OPTIMIZATION_LEVEL: debug ? '"-Onone"' : '"-O"',
      SWIFT_VERSION: "5.0",
      TARGETED_DEVICE_FAMILY: '"1,2"',
    };
    if (options.widgets) settings.CODE_SIGN_ENTITLEMENTS = `${name}/${name}.entitlements`;
    if (developmentTeam) settings.DEVELOPMENT_TEAM = developmentTeam;
    delete config.buildSettings.GCC_PREPROCESSOR_DEFINITIONS;
    Object.assign(config.buildSettings, settings);
  }

  // Grupo com os ficheiros, pendurado no grupo principal.
  const refs = new Map();
  for (const file of [...files.swift, ...files.other]) refs.set(file, addFileReference(project, file));
  const groupUuid = project.generateUuid();
  objects.PBXGroup[groupUuid] = {
    isa: "PBXGroup",
    children: [...refs.entries()].map(([file, uuid]) => ({ value: uuid, comment: file })),
    path: name,
    sourceTree: '"<group>"',
  };
  objects.PBXGroup[`${groupUuid}_comment`] = name;
  const mainGroup = objects.PBXGroup[project.getFirstProject().firstProject.mainGroup];
  mainGroup.children.push({ value: groupUuid, comment: name });

  // Fases: Swift em Sources; Frameworks e Resources vazias (o Swift liga o
  // SwiftUI/WidgetKit/ActivityKit sozinho).
  const sources = project.addBuildPhase([], "PBXSourcesBuildPhase", "Sources", target.uuid);
  for (const file of files.swift) {
    sources.buildPhase.files.push(addBuildFile(project, refs.get(file), file, "Sources"));
  }
  project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", target.uuid);
  project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", target.uuid);

  // Embed: a fase criada pelo addTarget tem de estar na app e conter o .appex.
  const productRef = target.pbxNativeTarget.productReference;
  const copyPhases = objects.PBXCopyFilesBuildPhase ?? {};
  const appPhaseIds = new Set(app.target.buildPhases.map((p) => p.value));
  const embed = Object.entries(copyPhases).find(
    ([uuid, phase]) =>
      !uuid.endsWith("_comment") &&
      appPhaseIds.has(uuid) &&
      String(phase.dstSubfolderSpec) === "13" &&
      phase.files.some((f) => objects.PBXBuildFile[f.value]?.fileRef === productRef),
  );
  if (!embed) throw new Error("oms-surfaces: não consegui embutir a extensão na app");
  const [embedUuid, embedPhase] = embed;
  embedPhase.name = '"Embed Foundation Extensions"';
  copyPhases[`${embedUuid}_comment`] = "Embed Foundation Extensions";
  for (const ref of app.target.buildPhases) {
    if (ref.value === embedUuid) ref.comment = "Embed Foundation Extensions";
  }
  for (const file of embedPhase.files) {
    const buildFile = objects.PBXBuildFile[file.value];
    if (buildFile?.fileRef === productRef) {
      buildFile.settings = { ATTRIBUTES: ["RemoveHeadersOnCopy"] };
      file.comment = `${name}.appex in Embed Foundation Extensions`;
      objects.PBXBuildFile[`${file.value}_comment`] = file.comment;
    }
  }

  // Atributos do alvo (o Xcode quer-os para a assinatura automática).
  const projectSection = project.getFirstProject().firstProject;
  projectSection.attributes = projectSection.attributes ?? {};
  projectSection.attributes.TargetAttributes = projectSection.attributes.TargetAttributes ?? {};
  projectSection.attributes.TargetAttributes[target.uuid] = {
    CreatedOnToolsVersion: "16.0",
    ...(developmentTeam ? { DevelopmentTeam: developmentTeam } : {}),
  };
  return true;
};

module.exports = {
  addExtensionTarget,
  extensionEntitlements,
  extensionInfoPlist,
  extensionSwiftSources,
  hasTarget,
  writeExtensionFiles,
};
