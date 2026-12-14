// Live Activity da Jam (ActivityKit). A app arranca-a ao entrar numa Jam,
// actualiza-a quando muda a música, a pausa, os membros ou a votação, e
// termina-a ao sair. A barra de progresso anda sozinha (timerInterval), por
// isso não há uma actualização por segundo.
//
// Sem NSSupportsLiveActivities no Info.plist (plugin sem
// OMS_IOS_LIVE_ACTIVITY=1) o pedido falha e tudo isto devolve false.
import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

enum OmsJamActivities {
  static var declaredInInfoPlist: Bool {
    (Bundle.main.object(forInfoDictionaryKey: "NSSupportsLiveActivities") as? Bool) == true
  }

  static var enabled: Bool {
    #if canImport(ActivityKit)
    guard declaredInInfoPlist else { return false }
    if #available(iOS 16.2, *) {
      return ActivityAuthorizationInfo().areActivitiesEnabled
    }
    #endif
    return false
  }

  static func startOrUpdate(attributesJson: String, stateJson: String) async -> Bool {
    #if canImport(ActivityKit)
    guard #available(iOS 16.2, *), enabled else { return false }
    let decoder = JSONDecoder()
    guard
      let attributesData = attributesJson.data(using: .utf8),
      let stateData = stateJson.data(using: .utf8),
      let attributes = try? decoder.decode(OmsJamActivityAttributes.self, from: attributesData),
      let state = try? decoder.decode(OmsJamActivityAttributes.ContentState.self, from: stateData)
    else { return false }
    return await apply(attributes: attributes, state: state)
    #else
    return false
    #endif
  }

  static func endAll() async {
    #if canImport(ActivityKit)
    guard #available(iOS 16.2, *) else { return }
    for activity in Activity<OmsJamActivityAttributes>.activities {
      await activity.end(nil, dismissalPolicy: .immediate)
    }
    #endif
  }

  #if canImport(ActivityKit)
  @available(iOS 16.2, *)
  private static func apply(
    attributes: OmsJamActivityAttributes,
    state: OmsJamActivityAttributes.ContentState
  ) async -> Bool {
    let content = ActivityContent(state: state, staleDate: staleDate(for: state))
    let activities = Activity<OmsJamActivityAttributes>.activities
    let current = activities.first { sameAttributes($0.attributes, attributes) && $0.activityState == .active }

    // Uma só Live Activity de Jam de cada vez: outra Jam, ou a mesma com
    // outro papel, fecha as antigas.
    for activity in activities where activity.id != current?.id {
      await activity.end(nil, dismissalPolicy: .immediate)
    }

    if let current {
      await current.update(content)
      return true
    }
    do {
      // Só resulta com a app em primeiro plano (regra do ActivityKit); entrar
      // numa Jam acontece sempre com a app aberta.
      _ = try Activity.request(attributes: attributes, content: content, pushType: nil)
      return true
    } catch {
      return false
    }
  }

  @available(iOS 16.2, *)
  private static func sameAttributes(_ a: OmsJamActivityAttributes, _ b: OmsJamActivityAttributes) -> Bool {
    a.jamId == b.jamId && a.isHost == b.isHost && a.hostName == b.hostName && a.title == b.title
      && a.nextLabel == b.nextLabel && a.pausedLabel == b.pausedLabel
  }

  /// Se a app deixar de actualizar (morta, sem rede), o sistema marca a
  /// actividade como desactualizada pouco depois de a música acabar.
  @available(iOS 16.2, *)
  private static func staleDate(for state: OmsJamActivityAttributes.ContentState) -> Date? {
    if state.paused || state.duration <= 0 {
      return Date().addingTimeInterval(30 * 60)
    }
    return state.endsAt.addingTimeInterval(60)
  }
  #endif
}
