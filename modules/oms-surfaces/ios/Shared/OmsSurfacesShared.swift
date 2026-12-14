// Partilhado entre a app (pod OmsSurfaces) e a extensão dos widgets
// (OmsMusicWidgets). O plugin (app.plugin.js) copia ESTE ficheiro para a
// pasta da extensão no prebuild: há uma só fonte, compilada nos dois alvos.
//
// As formas têm de bater certo com src/surfaces/model.ts (JSON da app).
import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

public enum OmsSurfacesShared {
  /// Chave do Info.plist (app e extensão) com o id do App Group. Só existe
  /// quando o plugin gera os widgets (OMS_IOS_WIDGETS=1).
  public static let appGroupInfoKey = "OmsAppGroupIdentifier"
  public static let snapshotKey = "oms.widget.snapshot"
  public static let nowPlayingKind = "OmsNowPlayingWidget"
  /// Abre a app no leitor (src/app/(player)/now-playing.tsx).
  public static let playerURL = URL(string: "omsmusic:///now-playing")!
  /// Abre o ecrã da Jam (src/app/jam.tsx).
  public static let jamURL = URL(string: "omsmusic:///jam")!

  public static var appGroupIdentifier: String? {
    let value = Bundle.main.object(forInfoDictionaryKey: appGroupInfoKey) as? String
    guard let value, !value.isEmpty else { return nil }
    return value
  }

  public static var sharedContainer: URL? {
    guard let group = appGroupIdentifier else { return nil }
    return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
  }

  public static var sharedDefaults: UserDefaults? {
    guard let group = appGroupIdentifier, sharedContainer != nil else { return nil }
    return UserDefaults(suiteName: group)
  }

  public static func readSnapshot() -> OmsWidgetSnapshot? {
    guard let data = sharedDefaults?.data(forKey: snapshotKey) else { return nil }
    return try? JSONDecoder().decode(OmsWidgetSnapshot.self, from: data)
  }

  public static func artworkURL(for snapshot: OmsWidgetSnapshot) -> URL? {
    guard let name = snapshot.artworkFile, let container = sharedContainer else { return nil }
    return container.appendingPathComponent(name)
  }
}

/// O que o widget "A tocar" mostra. A app escreve-o no App Group.
public struct OmsWidgetSnapshot: Codable, Hashable {
  public var songId: String?
  public var title: String
  public var artist: String
  public var album: String
  /// Origem da capa (file:// ou https). Só a app a lê.
  public var artworkUrl: String?
  public var playing: Bool
  public var jamLine: String?
  public var statusLabel: String
  public var emptyLabel: String
  public var updatedAtMs: Double
  /// Nome do ficheiro da capa já reduzida, dentro do App Group (posto pelo nativo).
  public var artworkFile: String?

  public init(
    songId: String?, title: String, artist: String, album: String, artworkUrl: String?,
    playing: Bool, jamLine: String?, statusLabel: String, emptyLabel: String,
    updatedAtMs: Double, artworkFile: String?
  ) {
    self.songId = songId
    self.title = title
    self.artist = artist
    self.album = album
    self.artworkUrl = artworkUrl
    self.playing = playing
    self.jamLine = jamLine
    self.statusLabel = statusLabel
    self.emptyLabel = emptyLabel
    self.updatedAtMs = updatedAtMs
    self.artworkFile = artworkFile
  }
}

#if canImport(ActivityKit)
/// Live Activity da Jam. O ActivityKit casa a app e a extensão pelo nome do
/// tipo, por isso o nome e os campos são iguais nos dois alvos (é o mesmo
/// ficheiro).
@available(iOS 16.1, *)
public struct OmsJamActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    public var songTitle: String
    public var songArtist: String
    public var paused: Bool
    /// Epoch ms em que a música estaria no segundo 0.
    public var startedAtMs: Double
    public var elapsed: Double
    public var duration: Double
    public var nextTitle: String?
    public var nextArtist: String?
    public var membersLine: String
    public var skipLine: String?

    public var startedAt: Date { Date(timeIntervalSince1970: startedAtMs / 1000) }
    public var endsAt: Date { startedAt.addingTimeInterval(max(duration, 1)) }
  }

  public var jamId: String
  public var hostName: String
  public var isHost: Bool
  public var title: String
  public var nextLabel: String
  public var pausedLabel: String
}
#endif
