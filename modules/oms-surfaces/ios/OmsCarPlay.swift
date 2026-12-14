// CarPlay áudio (com.apple.developer.carplay-audio).
//
// A cena do CarPlay só existe quando o plugin a declara no Info.plist
// (OMS_IOS_CARPLAY=1); sem isso esta classe nunca é instanciada.
//
// Desenho: o Swift desenha os modelos (CPTabBarTemplate com Fila, Gostos e
// Playlists; CPNowPlayingTemplate), a app em JS decide o conteúdo. A app
// manda os separadores já prontos (setCarPlayTabs); um toque volta à app
// como evento "onCarPlayAction"; abrir uma playlist pede à app as músicas e
// espera pela resposta (resolveCarPlayList). O ecrã A tocar é o do sistema,
// alimentado pelo MPNowPlayingInfoCenter e pelo MPRemoteCommandCenter que o
// expo-audio e o oms-native já preenchem para o ecrã bloqueado.
import CarPlay
import Foundation
import UIKit

// MARK: - Modelo (JSON de src/surfaces/model.ts)

struct OmsCarPlayItem: Codable {
  var id: String
  var title: String
  var subtitle: String?
  var artworkUrl: String?
  var playing: Bool
  var browsable: Bool
}

struct OmsCarPlaySection: Codable {
  var header: String?
  var items: [OmsCarPlayItem]
}

struct OmsCarPlayTab: Codable {
  var id: String
  var title: String
  var systemImage: String
  var emptyText: String
  var sections: [OmsCarPlaySection]
}

// MARK: - Cena

/// Nome fixo para o Info.plist (UISceneDelegateClassName), independente do
/// módulo Swift onde o pod a compila.
@objc(OmsCarPlaySceneDelegate)
public final class OmsCarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didConnect interfaceController: CPInterfaceController
  ) {
    OmsCarPlayHub.shared.connect(interfaceController)
  }

  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didDisconnectInterfaceController interfaceController: CPInterfaceController
  ) {
    OmsCarPlayHub.shared.disconnect(interfaceController)
  }
}

// MARK: - Hub

final class OmsCarPlayHub: NSObject, CPNowPlayingTemplateObserver {
  static let shared = OmsCarPlayHub()

  /// Posto pelo módulo Expo: (nome do evento, corpo).
  var emit: ((String, [String: Any?]) -> Void)?

  private var interfaceController: CPInterfaceController?
  private var tabs: [OmsCarPlayTab] = []
  private var tabTemplates: [String: CPListTemplate] = [:]
  private var tabBar: CPTabBarTemplate?
  private var pending: [String: () -> Void] = [:]
  private let images = NSCache<NSString, UIImage>()
  private var observingNowPlaying = false

  /// Tempo máximo à espera da app para abrir uma playlist.
  private let requestTimeout: TimeInterval = 10

  var isConnected: Bool { interfaceController != nil }

  static var declaredInInfoPlist: Bool {
    guard
      let manifest = Bundle.main.object(forInfoDictionaryKey: "UIApplicationSceneManifest") as? [String: Any],
      let configurations = manifest["UISceneConfigurations"] as? [String: Any]
    else { return false }
    return configurations["CPTemplateApplicationSceneSessionRoleApplication"] != nil
  }

  // MARK: Ligação

  func connect(_ controller: CPInterfaceController) {
    onMain {
      self.interfaceController = controller
      self.configureNowPlaying()
      let root = self.buildTabBar()
      controller.setRootTemplate(root, animated: false, completion: nil)
      self.emit?("onCarPlayConnection", ["connected": true])
    }
  }

  func disconnect(_ controller: CPInterfaceController) {
    onMain {
      guard self.interfaceController === controller else { return }
      self.interfaceController = nil
      self.tabBar = nil
      self.tabTemplates = [:]
      self.tabs = []
      self.images.removeAllObjects()
      for (_, complete) in self.pending { complete() }
      self.pending = [:]
      self.emit?("onCarPlayConnection", ["connected": false])
    }
  }

  // MARK: Conteúdo vindo da app

  func setTabs(json: String) {
    guard let data = json.data(using: .utf8),
          let decoded = try? JSONDecoder().decode([OmsCarPlayTab].self, from: data)
    else { return }
    onMain {
      if decoded.isEmpty {
        self.images.removeAllObjects()
        self.interfaceController?.popToRootTemplate(animated: false, completion: nil)
        for (_, complete) in self.pending { complete() }
        self.pending = [:]
      }
      let sameShape = decoded.map(\.id) == self.tabs.map(\.id)
      self.tabs = decoded
      guard self.interfaceController != nil, let tabBar = self.tabBar else { return }
      if sameShape {
        for tab in decoded {
          self.tabTemplates[tab.id]?.updateSections(self.sections(for: tab))
        }
      } else {
        tabBar.updateTemplates(self.makeTabTemplates())
      }
    }
  }

  func resolveList(requestId: String, json: String?) {
    onMain {
      guard let complete = self.pending.removeValue(forKey: requestId) else { return }
      defer { complete() }
      guard
        let json,
        let data = json.data(using: .utf8),
        let tab = try? JSONDecoder().decode(OmsCarPlayTab.self, from: data),
        let controller = self.interfaceController
      else { return }
      let template = self.listTemplate(for: tab)
      controller.pushTemplate(template, animated: true, completion: nil)
    }
  }

  // MARK: Modelos

  private func buildTabBar() -> CPTabBarTemplate {
    let bar = CPTabBarTemplate(templates: makeTabTemplates())
    tabBar = bar
    return bar
  }

  private func makeTabTemplates() -> [CPTemplate] {
    tabTemplates = [:]
    let limit = max(1, CPTabBarTemplate.maximumTabCount)
    // The scene connects before the JS bridge is ready. A tab bar must
    // have a root template even during that first, signed-out frame.
    if tabs.isEmpty {
      let loading = CPListTemplate(title: "OMS Music", sections: [])
      loading.tabTitle = "OMS Music"
      loading.tabImage = UIImage(systemName: "music.note")
      return [loading]
    }
    return tabs.prefix(limit).map { (tab) -> CPTemplate in
      let template = listTemplate(for: tab)
      template.tabTitle = tab.title
      template.tabImage = UIImage(systemName: tab.systemImage)
      tabTemplates[tab.id] = template
      return template
    }
  }

  private func listTemplate(for tab: OmsCarPlayTab) -> CPListTemplate {
    let template = CPListTemplate(title: tab.title, sections: sections(for: tab))
    template.emptyViewTitleVariants = [tab.emptyText]
    return template
  }

  private func sections(for tab: OmsCarPlayTab) -> [CPListSection] {
    let limit = CPListTemplate.maximumItemCount
    var remaining = limit
    var result: [CPListSection] = []
    for section in tab.sections where remaining > 0 {
      let items: [CPListItem] = section.items.prefix(remaining).map { listItem($0, listId: tab.id) }
      remaining -= items.count
      if let header = section.header {
        result.append(CPListSection(items: items, header: header, sectionIndexTitle: nil))
      } else {
        result.append(CPListSection(items: items))
      }
    }
    return result
  }

  private func listItem(_ model: OmsCarPlayItem, listId: String) -> CPListItem {
    let item = CPListItem(text: model.title, detailText: model.subtitle, image: placeholderImage())
    item.isPlaying = model.playing
    item.playingIndicatorLocation = .trailing
    if model.browsable {
      item.accessoryType = .disclosureIndicator
    }
    item.handler = { [weak self] _, completion in
      guard let self else {
        completion()
        return
      }
      self.select(model, listId: listId, completion: completion)
    }
    if let url = model.artworkUrl {
      loadImage(url) { image in
        if let image { item.setImage(image) }
      }
    }
    return item
  }

  private func select(_ model: OmsCarPlayItem, listId: String, completion: @escaping () -> Void) {
    let requestId = UUID().uuidString
    if model.browsable {
      // O CarPlay mostra uma roda no item até se chamar completion.
      pending[requestId] = completion
      DispatchQueue.main.asyncAfter(deadline: .now() + requestTimeout) { [weak self] in
        self?.pending.removeValue(forKey: requestId)?()
      }
      emit?("onCarPlayAction", ["listId": listId, "itemId": model.id, "requestId": requestId])
      return
    }
    emit?("onCarPlayAction", ["listId": listId, "itemId": model.id, "requestId": requestId])
    completion()
    showNowPlaying()
  }

  // MARK: A tocar

  private func configureNowPlaying() {
    let nowPlaying = CPNowPlayingTemplate.shared
    nowPlaying.isUpNextButtonEnabled = true
    nowPlaying.isAlbumArtistButtonEnabled = false
    if !observingNowPlaying {
      nowPlaying.add(self)
      observingNowPlaying = true
    }
  }

  private func showNowPlaying() {
    guard let controller = interfaceController else { return }
    if controller.topTemplate === CPNowPlayingTemplate.shared { return }
    controller.pushTemplate(CPNowPlayingTemplate.shared, animated: true, completion: nil)
  }

  func nowPlayingTemplateUpNextButtonTapped(_ nowPlayingTemplate: CPNowPlayingTemplate) {
    guard let controller = interfaceController, let queue = tabs.first(where: { $0.id == "queue" }) else { return }
    controller.pushTemplate(listTemplate(for: queue), animated: true, completion: nil)
  }

  func nowPlayingTemplateAlbumArtistButtonTapped(_ nowPlayingTemplate: CPNowPlayingTemplate) {}

  // MARK: Imagens

  private func placeholderImage() -> UIImage? {
    UIImage(systemName: "music.note")
  }

  private func loadImage(_ source: String, completion: @escaping (UIImage?) -> Void) {
    if let cached = images.object(forKey: source as NSString) {
      completion(cached)
      return
    }
    guard let url = URL(string: source) else {
      completion(nil)
      return
    }
    let side = CPListItem.maximumImageSize
    let finish: (UIImage?) -> Void = { [weak self] image in
      let sized = image.map { Self.fit($0, in: side) }
      if let sized { self?.images.setObject(sized, forKey: source as NSString) }
      DispatchQueue.main.async { completion(sized) }
    }
    if url.isFileURL {
      DispatchQueue.global(qos: .utility).async { finish(UIImage(contentsOfFile: url.path)) }
      return
    }
    URLSession.shared.dataTask(with: url) { data, _, _ in
      finish(data.flatMap(UIImage.init(data:)))
    }.resume()
  }

  private static func fit(_ image: UIImage, in size: CGSize) -> UIImage {
    let screenScale = UIScreen.main.scale
    let target = CGSize(width: size.width * screenScale, height: size.height * screenScale)
    guard image.size.width > target.width || image.size.height > target.height else { return image }
    let factor = min(target.width / image.size.width, target.height / image.size.height)
    let scaled = CGSize(width: image.size.width * factor, height: image.size.height * factor)
    let format = UIGraphicsImageRendererFormat.default()
    format.scale = 1
    return UIGraphicsImageRenderer(size: scaled, format: format).image { _ in
      image.draw(in: CGRect(origin: .zero, size: scaled))
    }
  }

  private func onMain(_ work: @escaping () -> Void) {
    if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
  }
}
