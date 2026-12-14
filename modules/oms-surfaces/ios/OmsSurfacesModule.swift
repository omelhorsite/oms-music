// OmsSurfacesModule - a ponte JS das superfícies do iOS fora da app.
//
//  - Live Activity da Jam (OmsJamActivities.swift);
//  - widget "A tocar" via App Group (OmsWidgetStore.swift);
//  - CarPlay áudio (OmsCarPlay.swift).
//
// Cada uma só funciona quando o plugin (app.plugin.js) a gerou; o resto do
// tempo estas funções devolvem false / não fazem nada, e a app não muda.
import ExpoModulesCore

public final class OmsSurfacesModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OmsSurfaces")

    Events("onCarPlayAction", "onCarPlayConnection")

    OnCreate {
      OmsCarPlayHub.shared.emit = { [weak self] name, body in
        self?.sendEvent(name, body)
      }
    }

    OnDestroy {
      OmsCarPlayHub.shared.emit = nil
    }

    Function("getCapabilities") { () -> [String: Bool] in
      [
        "liveActivities": OmsJamActivities.enabled,
        "widgets": OmsWidgetStore.available,
        "carPlay": OmsCarPlayHub.declaredInInfoPlist,
      ]
    }

    AsyncFunction("startOrUpdateJamActivity") { (attributesJson: String, stateJson: String, promise: Promise) in
      Task {
        let ok = await OmsJamActivities.startOrUpdate(attributesJson: attributesJson, stateJson: stateJson)
        promise.resolve(ok)
      }
    }

    AsyncFunction("endJamActivities") { (promise: Promise) in
      Task {
        await OmsJamActivities.endAll()
        promise.resolve(nil)
      }
    }

    AsyncFunction("writeWidgetSnapshot") { (snapshotJson: String, promise: Promise) in
      OmsWidgetStore.write(json: snapshotJson) { ok in
        promise.resolve(ok)
      }
    }

    Function("setCarPlayTabs") { (tabsJson: String) in
      OmsCarPlayHub.shared.setTabs(json: tabsJson)
    }

    Function("resolveCarPlayList") { (requestId: String, tabJson: String?) in
      OmsCarPlayHub.shared.resolveList(requestId: requestId, json: tabJson)
    }

    Function("isCarPlayConnected") { () -> Bool in
      OmsCarPlayHub.shared.isConnected
    }
  }
}
