/**
 * O plugin do oms-surfaces sobre o pbxproj que o prebuild do Expo 57 gera
 * para esta app (fixtures/project.pbxproj, tirado de um prebuild sem
 * variáveis). Não substitui um build no Xcode, mas apanha o alvo mal ligado.
 */
import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { addCarPlayScene } from "../carplay";
import {
  addExtensionTarget,
  extensionInfoPlist,
  extensionSwiftSources,
  writeExtensionFiles,
} from "../extension";
import { normalizeSurfaceOptions, surfaceOptionsFromEnv } from "../options";

// O pacote `xcode` (o mesmo que o withXcodeProject usa) não tem tipos.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const xcode = require("xcode");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pbxprojParser = require("xcode/lib/parser/pbxproj");

/** toMatchObject sem depender dele (o shim de tipos do bun:test não o tem). */
const expectSubset = (actual: object, expected: Record<string, unknown>) =>
  expect(Object.fromEntries(Object.keys(expected).map((k) => [k, (actual as Record<string, unknown>)[k]]))).toEqual(
    expected,
  );

const BUNDLE = "pt.omelhorsite.music";
const FIXTURE = path.join(import.meta.dir, "fixtures", "project.pbxproj");

const load = () => {
  const project = xcode.project(FIXTURE);
  project.parseSync();
  return project;
};

const roundTrip = (project: { writeSync(): string }) => {
  const reparsed = xcode.project(FIXTURE);
  reparsed.hash = pbxprojParser.parse(project.writeSync());
  return reparsed;
};

const files = {
  swift: ["OmsJamLiveActivity.swift", "OmsMusicWidgets.swift", "OmsNowPlayingWidget.swift", "OmsSurfacesShared.swift"],
  other: ["Info.plist", "OmsMusicWidgets.entitlements"],
};
const versions = { marketingVersion: "2.1.4", buildNumber: "261214.1200" };

const entries = (section: Record<string, unknown>) =>
  Object.entries(section).filter(([k]) => !k.endsWith("_comment")) as [string, any][];

describe("opções", () => {
  test("sem variáveis nada liga", () => {
    const options = normalizeSurfaceOptions(surfaceOptionsFromEnv({}, BUNDLE), BUNDLE);
    expectSubset(options, { widgets: false, liveActivity: false, carPlay: false });
  });

  test("variáveis e omissões", () => {
    const options = normalizeSurfaceOptions(
      surfaceOptionsFromEnv({ OMS_IOS_WIDGETS: "1", OMS_IOS_LIVE_ACTIVITY: "true", OMS_IOS_CARPLAY: "0" }, BUNDLE),
      BUNDLE,
    );
    expectSubset(options, {
      widgets: true,
      liveActivity: true,
      carPlay: false,
      appGroup: "group.pt.omelhorsite.music",
      extensionBundleIdentifier: "pt.omelhorsite.music.widgets",
      extensionName: "OmsMusicWidgets",
    });
  });

  test("recusa bundle de extensão fora da app e App Group inválido", () => {
    expect(() =>
      normalizeSurfaceOptions({ liveActivity: true, extensionBundleIdentifier: "pt.outro.widgets" }, BUNDLE),
    ).toThrow();
    expect(() => normalizeSurfaceOptions({ widgets: true, appGroup: "pt.music" }, BUNDLE)).toThrow();
  });
});

describe("alvo da extensão", () => {
  const options = normalizeSurfaceOptions({ widgets: true, liveActivity: true }, BUNDLE);

  test("cria o alvo, depende dele e embute o .appex na app", () => {
    const project = load();
    expect(addExtensionTarget(project, options, files, versions)).toBe(true);
    const objects = roundTrip(project).hash.project.objects;

    const targets = entries(objects.PBXNativeTarget);
    const app = targets.find(([, t]) => t.productType.includes("application"))![1];
    const [extUuid, ext] = targets.find(([, t]) => t.productType.includes("app-extension"))!;

    // Dependência app -> extensão.
    expect(app.dependencies).toHaveLength(1);
    const dependency = objects.PBXTargetDependency[app.dependencies[0].value];
    expect(dependency.target).toBe(extUuid);

    // Embed Foundation Extensions (dstSubfolderSpec 13 = PlugIns) com o produto.
    const embedRef = app.buildPhases.find((p: { comment: string }) => p.comment === "Embed Foundation Extensions");
    const embed = objects.PBXCopyFilesBuildPhase[embedRef.value];
    expect(String(embed.dstSubfolderSpec)).toBe("13");
    expect(objects.PBXBuildFile[embed.files[0].value].fileRef).toBe(ext.productReference);

    // Só o Swift compila; Info.plist e entitlements ficam fora das fases.
    const sources = objects.PBXSourcesBuildPhase[ext.buildPhases[0].value];
    expect(sources.files.map((f: { comment: string }) => f.comment).sort()).toEqual(
      files.swift.map((f) => `${f} in Sources`).sort(),
    );

    const product = objects.PBXFileReference[ext.productReference];
    expect(Object.values(product)).not.toContain("undefined");

    const configs = objects.XCConfigurationList[ext.buildConfigurationList].buildConfigurations.map(
      (c: { value: string }) => objects.XCBuildConfiguration[c.value],
    );
    expect(configs).toHaveLength(2);
    for (const config of configs) {
      const s = config.buildSettings;
      expect(s.PRODUCT_BUNDLE_IDENTIFIER).toBe("pt.omelhorsite.music.widgets");
      expect(s.INFOPLIST_FILE).toBe("OmsMusicWidgets/Info.plist");
      expect(s.CODE_SIGN_ENTITLEMENTS).toBe("OmsMusicWidgets/OmsMusicWidgets.entitlements");
      expect(s.IPHONEOS_DEPLOYMENT_TARGET).toBe("16.4");
      expect(s.MARKETING_VERSION).toBe("2.1.4");
      expect(s.CURRENT_PROJECT_VERSION).toBe("261214.1200");
      expect(s.SWIFT_ACTIVE_COMPILATION_CONDITIONS).toContain("OMS_WIDGETS_HOME OMS_LIVE_ACTIVITY");
    }
  });

  test("idempotente", () => {
    const project = load();
    addExtensionTarget(project, options, files, versions);
    expect(addExtensionTarget(project, options, files, versions)).toBe(false);
    expect(entries(project.pbxNativeTargetSection())).toHaveLength(2);
  });

  test("só a Live Activity: sem entitlements nem widget", () => {
    const project = load();
    const live = normalizeSurfaceOptions({ liveActivity: true }, BUNDLE);
    addExtensionTarget(project, live, { swift: files.swift, other: ["Info.plist"] }, versions);
    const configs = entries(project.pbxXCBuildConfigurationSection()).filter(
      ([, c]) => c.buildSettings.PRODUCT_BUNDLE_IDENTIFIER === "pt.omelhorsite.music.widgets",
    );
    for (const [, c] of configs) {
      expect(c.buildSettings.CODE_SIGN_ENTITLEMENTS).toBeUndefined();
      expect(c.buildSettings.SWIFT_ACTIVE_COMPILATION_CONDITIONS).not.toContain("OMS_WIDGETS_HOME");
      expect(c.buildSettings.SWIFT_ACTIVE_COMPILATION_CONDITIONS).toContain("OMS_LIVE_ACTIVITY");
    }
  });
});

describe("ficheiros da extensão", () => {
  test("copia o Swift partilhado e escreve Info.plist e entitlements", () => {
    const dir = path.join(os.tmpdir(), `oms-surfaces-${process.pid}-${Date.now()}`);
    fs.mkdirSync(dir, { recursive: true });
    try {
      const options = normalizeSurfaceOptions({ widgets: true }, BUNDLE);
      const written = writeExtensionFiles(dir, options, "Música");
      expect(written.swift).toEqual(extensionSwiftSources().map((f) => path.basename(f)));
      expect(written.swift).toContain("OmsSurfacesShared.swift");
      expect(written.other).toEqual(["Info.plist", "OmsMusicWidgets.entitlements"]);
      const info = fs.readFileSync(path.join(dir, "OmsMusicWidgets", "Info.plist"), "utf8");
      expect(info).toContain("com.apple.widgetkit-extension");
      expect(info).toContain("group.pt.omelhorsite.music");
      expect(info).toContain("$(CURRENT_PROJECT_VERSION)");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test("sem widgets o Info.plist não fala de App Group", () => {
    expect(extensionInfoPlist({ displayName: "Música", appGroup: "group.x", widgets: false })).not.toContain(
      "OmsAppGroupIdentifier",
    );
  });
});

describe("cena do CarPlay", () => {
  test("acrescenta a cena sem tocar na da janela", () => {
    const window = [
      {
        UISceneConfigurationName: "Default Configuration",
        UISceneDelegateClassName: "$(PRODUCT_MODULE_NAME).SceneDelegate",
      },
    ];
    const info = addCarPlayScene({
      CFBundleName: "x",
      UIApplicationSceneManifest: {
        UIApplicationSupportsMultipleScenes: false,
        UISceneConfigurations: { UIWindowSceneSessionRoleApplication: window },
      },
    });
    const configurations = info.UIApplicationSceneManifest.UISceneConfigurations;
    expect(configurations.UIWindowSceneSessionRoleApplication).toEqual(window);
    expect(configurations.CPTemplateApplicationSceneSessionRoleApplication).toEqual([
      {
        UISceneClassName: "CPTemplateApplicationScene",
        UISceneConfigurationName: "CarPlay",
        UISceneDelegateClassName: "OmsCarPlaySceneDelegate",
      },
    ]);
    expect(info.CFBundleName).toBe("x");
  });
});
