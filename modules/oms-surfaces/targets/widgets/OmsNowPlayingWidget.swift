// Widget "A tocar": a música actual (ou a última), a capa, se está a tocar,
// e a Jam em que se está. A app escreve o snapshot no App Group e pede o
// redesenho a cada mudança (OmsWidgetStore.swift), por isso a timeline é de
// uma só entrada e nunca expira sozinha. Tocar abre o leitor.
#if OMS_WIDGETS_HOME
import SwiftUI
import UIKit
import WidgetKit

struct OmsNowPlayingEntry: TimelineEntry {
  let date: Date
  let snapshot: OmsWidgetSnapshot?
  let artwork: UIImage?
}

struct OmsNowPlayingProvider: TimelineProvider {
  func placeholder(in context: Context) -> OmsNowPlayingEntry {
    OmsNowPlayingEntry(date: Date(), snapshot: nil, artwork: nil)
  }

  func getSnapshot(in context: Context, completion: @escaping (OmsNowPlayingEntry) -> Void) {
    completion(current())
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<OmsNowPlayingEntry>) -> Void) {
    completion(Timeline(entries: [current()], policy: .never))
  }

  private func current() -> OmsNowPlayingEntry {
    let snapshot = OmsSurfacesShared.readSnapshot()
    let artwork = snapshot
      .flatMap(OmsSurfacesShared.artworkURL(for:))
      .flatMap { UIImage(contentsOfFile: $0.path) }
    return OmsNowPlayingEntry(date: Date(), snapshot: snapshot, artwork: artwork)
  }
}

struct OmsNowPlayingWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: OmsSurfacesShared.nowPlayingKind, provider: OmsNowPlayingProvider()) { entry in
      OmsNowPlayingView(entry: entry)
        .widgetURL(OmsSurfacesShared.playerURL)
    }
    .configurationDisplayName(Text(OmsWidgetText.displayName))
    .description(Text(OmsWidgetText.description))
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
  }
}

/// Texto antes de a app escrever o primeiro snapshot (galeria de widgets).
enum OmsWidgetText {
  private static var portuguese: Bool {
    (Locale.preferredLanguages.first ?? "pt").hasPrefix("pt")
  }

  static var displayName: String { portuguese ? "A tocar" : "Now playing" }
  static var description: String {
    portuguese ? "A música que está a tocar no OMS Music." : "What's playing in OMS Music."
  }
  static var empty: String { portuguese ? "Nada a tocar" : "Nothing playing" }
}

struct OmsNowPlayingView: View {
  @Environment(\.widgetFamily) private var family
  let entry: OmsNowPlayingEntry

  private var hasSong: Bool { !(entry.snapshot?.title.isEmpty ?? true) }
  private var emptyText: String { entry.snapshot?.emptyLabel ?? OmsWidgetText.empty }

  var body: some View {
    switch family {
    case .accessoryInline:
      inline
    case .accessoryRectangular:
      rectangular
    case .systemMedium:
      medium.omsWidgetBackground(Color(.systemBackground))
    default:
      small.omsWidgetBackground(Color(.systemBackground))
    }
  }

  // MARK: Ecrã bloqueado

  private var inline: some View {
    let snapshot = entry.snapshot
    return Label(
      hasSong ? "\(snapshot!.title) · \(snapshot!.artist)" : emptyText,
      systemImage: snapshot?.playing == true ? "play.fill" : "music.note"
    )
  }

  private var rectangular: some View {
    VStack(alignment: .leading, spacing: 1) {
      if let snapshot = entry.snapshot, hasSong {
        Label(snapshot.jamLine ?? snapshot.statusLabel, systemImage: snapshot.jamLine == nil ? "music.note" : "person.2.fill")
          .font(.caption2)
          .lineLimit(1)
        Text(snapshot.title).font(.headline).lineLimit(1)
        Text(snapshot.artist).font(.caption).lineLimit(1)
      } else {
        Label(emptyText, systemImage: "music.note").font(.headline)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  // MARK: Ecrã principal

  private var artwork: some View {
    Group {
      if let image = entry.artwork {
        Image(uiImage: image).resizable().aspectRatio(contentMode: .fill)
      } else {
        ZStack {
          omsBrand
          Image(systemName: "music.note").font(.title2).foregroundStyle(.white)
        }
      }
    }
    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
  }

  private var status: some View {
    HStack(spacing: 4) {
      Image(systemName: entry.snapshot?.playing == true ? "play.fill" : "pause.fill")
      Text(entry.snapshot?.statusLabel ?? emptyText).lineLimit(1)
    }
    .font(.caption2.weight(.semibold))
    .foregroundStyle(omsBrand)
  }

  private var small: some View {
    VStack(alignment: .leading, spacing: 6) {
      artwork.frame(width: 64, height: 64)
      Spacer(minLength: 0)
      if let snapshot = entry.snapshot, hasSong {
        Text(snapshot.title).font(.subheadline.weight(.semibold)).lineLimit(2)
        Text(snapshot.artist).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      } else {
        Text(emptyText).font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private var medium: some View {
    HStack(spacing: 12) {
      artwork.frame(width: 110, height: 110)
      VStack(alignment: .leading, spacing: 4) {
        if let snapshot = entry.snapshot, hasSong {
          status
          Text(snapshot.title).font(.headline).lineLimit(2)
          Text(snapshot.artist).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
          if !snapshot.album.isEmpty {
            Text(snapshot.album).font(.caption).foregroundStyle(.secondary).lineLimit(1)
          }
          Spacer(minLength: 0)
          if let jam = snapshot.jamLine {
            Label(jam, systemImage: "person.2.fill").font(.caption2).foregroundStyle(omsBrand).lineLimit(1)
          }
        } else {
          Text(emptyText).font(.headline).foregroundStyle(.secondary)
          Spacer(minLength: 0)
        }
      }
      Spacer(minLength: 0)
    }
  }
}
#endif
