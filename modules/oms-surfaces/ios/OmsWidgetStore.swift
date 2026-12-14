// Escreve no App Group o que o widget "A tocar" mostra e pede ao WidgetKit
// que o redesenhe. A capa é copiada (ficheiro local) ou descarregada (URL),
// reduzida e guardada no contentor partilhado: a extensão não pode ir à rede
// com o token da sessão nem ler a pasta da app.
//
// Sem App Group (plugin sem OMS_IOS_WIDGETS=1) não há contentor e tudo isto
// devolve false.
import Foundation
import CryptoKit
import UIKit
import WidgetKit

enum OmsWidgetStore {
  private static let artworkSourceKey = "oms.widget.artworkSource"
  private static let artworkFileKey = "oms.widget.artworkFile"
  private static let artworkSide: CGFloat = 360
  private static let queue = DispatchQueue(label: "pt.omelhorsite.music.widgets", qos: .utility)

  static var available: Bool { OmsSurfacesShared.sharedDefaults != nil }

  static func write(json: String, completion: @escaping (Bool) -> Void) {
    guard
      let defaults = OmsSurfacesShared.sharedDefaults,
      let container = OmsSurfacesShared.sharedContainer,
      let data = json.data(using: .utf8),
      let snapshot = try? JSONDecoder().decode(OmsWidgetSnapshot.self, from: data)
    else {
      completion(false)
      return
    }

    queue.async { [snapshot] in
      var snapshot = snapshot
      snapshot.artworkFile = artworkFile(for: snapshot.artworkUrl, defaults: defaults, container: container)
      // A URL da capa pode conter a credencial da sessão. Só a imagem e
      // um resumo opaco da origem atravessam o limite do App Group.
      snapshot.artworkUrl = nil
      guard let encoded = try? JSONEncoder().encode(snapshot) else {
        completion(false)
        return
      }
      defaults.set(encoded, forKey: OmsSurfacesShared.snapshotKey)
      WidgetCenter.shared.reloadTimelines(ofKind: OmsSurfacesShared.nowPlayingKind)
      completion(true)
    }
  }

  /// Reaproveita a capa se a origem não mudou; senão troca-a.
  private static func artworkFile(for source: String?, defaults: UserDefaults, container: URL) -> String? {
    let fingerprint = source.map { Data(SHA256.hash(data: Data($0.utf8))).base64EncodedString() }
    let previousSource = defaults.string(forKey: artworkSourceKey)
    let previousFile = defaults.string(forKey: artworkFileKey)
    if let fingerprint, fingerprint == previousSource, let previousFile,
       FileManager.default.fileExists(atPath: container.appendingPathComponent(previousFile).path) {
      return previousFile
    }

    var newFile: String?
    if let source, let image = loadImage(from: source) {
      let name = "oms-widget-artwork-\(UUID().uuidString).jpg"
      if let jpeg = scaled(image).jpegData(compressionQuality: 0.85),
         (try? jpeg.write(to: container.appendingPathComponent(name), options: .atomic)) != nil {
        newFile = name
      }
    }
    if let previousFile, previousFile != newFile {
      try? FileManager.default.removeItem(at: container.appendingPathComponent(previousFile))
    }
    defaults.set(newFile == nil ? nil : fingerprint, forKey: artworkSourceKey)
    defaults.set(newFile, forKey: artworkFileKey)
    return newFile
  }

  private static func loadImage(from source: String) -> UIImage? {
    guard let url = URL(string: source) else { return nil }
    if url.isFileURL {
      return UIImage(contentsOfFile: url.path)
    }
    guard url.scheme == "https" || url.scheme == "http" else { return nil }
    // Síncrono de propósito: corre na fila utilitária, e o widget só se
    // recarrega depois de a capa estar no sítio.
    let semaphore = DispatchSemaphore(value: 0)
    var result: UIImage?
    var request = URLRequest(url: url)
    request.timeoutInterval = 15
    let task = URLSession.shared.dataTask(with: request) { data, response, _ in
      if let data, (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) ?? true {
        result = UIImage(data: data)
      }
      semaphore.signal()
    }
    task.resume()
    _ = semaphore.wait(timeout: .now() + 20)
    return result
  }

  private static func scaled(_ image: UIImage) -> UIImage {
    let longest = max(image.size.width, image.size.height)
    guard longest > artworkSide, longest > 0 else { return image }
    let factor = artworkSide / longest
    let size = CGSize(width: image.size.width * factor, height: image.size.height * factor)
    let format = UIGraphicsImageRendererFormat.default()
    format.scale = 1
    return UIGraphicsImageRenderer(size: size, format: format).image { _ in
      image.draw(in: CGRect(origin: .zero, size: size))
    }
  }
}
