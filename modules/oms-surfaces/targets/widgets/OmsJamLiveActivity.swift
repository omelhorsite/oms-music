// Live Activity da Jam: ecrã bloqueado, Dynamic Island e StandBy.
// Mostra a música da Jam, o tempo (a barra anda sozinha pelo relógio), quem
// é o anfitrião, quantas pessoas estão, a próxima música e a votação para
// saltar. Tocar abre o ecrã da Jam.
#if OMS_LIVE_ACTIVITY
import ActivityKit
import SwiftUI
import WidgetKit

struct OmsJamLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: OmsJamActivityAttributes.self) { context in
      OmsJamLockScreenView(attributes: context.attributes, state: context.state)
        .padding(14)
        .activitySystemActionForegroundColor(omsBrand)
        .widgetURL(OmsSurfacesShared.jamURL)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Label {
            Text(context.attributes.title).lineLimit(1)
          } icon: {
            Image(systemName: "person.2.wave.2.fill")
          }
          .font(.caption)
          .foregroundStyle(omsBrand)
        }
        DynamicIslandExpandedRegion(.trailing) {
          Text(context.state.membersLine).font(.caption).foregroundStyle(.secondary).lineLimit(1)
        }
        DynamicIslandExpandedRegion(.center) {
          VStack(spacing: 2) {
            Text(context.state.songTitle).font(.headline).lineLimit(1)
            Text(context.state.songArtist).font(.caption).foregroundStyle(.secondary).lineLimit(1)
          }
        }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(alignment: .leading, spacing: 6) {
            OmsJamProgress(state: context.state, pausedLabel: context.attributes.pausedLabel)
            OmsJamFooter(attributes: context.attributes, state: context.state)
          }
        }
      } compactLeading: {
        Image(systemName: context.state.paused ? "pause.fill" : "music.note")
          .foregroundStyle(omsBrand)
      } compactTrailing: {
        if context.state.paused || context.state.duration <= 0 {
          Text(context.state.membersLine).font(.caption2).lineLimit(1).frame(maxWidth: 64)
        } else {
          Text(timerInterval: Date()...max(Date(), context.state.endsAt), countsDown: true)
            .monospacedDigit()
            .font(.caption2)
            .frame(maxWidth: 44)
        }
      } minimal: {
        Image(systemName: "person.2.wave.2.fill").foregroundStyle(omsBrand)
      }
      .widgetURL(OmsSurfacesShared.jamURL)
      .keylineTint(omsBrand)
    }
  }
}

struct OmsJamLockScreenView: View {
  let attributes: OmsJamActivityAttributes
  let state: OmsJamActivityAttributes.ContentState

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 12) {
        ZStack {
          RoundedRectangle(cornerRadius: 10, style: .continuous).fill(omsBrand)
          Image(systemName: "person.2.wave.2.fill").foregroundStyle(.white)
        }
        .frame(width: 44, height: 44)
        VStack(alignment: .leading, spacing: 1) {
          Text("\(attributes.title) · \(state.membersLine)")
            .font(.caption)
            .foregroundStyle(.secondary)
            .lineLimit(1)
          Text(state.songTitle).font(.headline).lineLimit(1)
          Text(state.songArtist).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
        }
        Spacer(minLength: 0)
        if state.paused {
          Image(systemName: "pause.circle.fill").font(.title2).foregroundStyle(omsBrand)
        }
      }
      OmsJamProgress(state: state, pausedLabel: attributes.pausedLabel)
      OmsJamFooter(attributes: attributes, state: state)
    }
  }
}

struct OmsJamProgress: View {
  let state: OmsJamActivityAttributes.ContentState
  let pausedLabel: String

  var body: some View {
    if state.duration <= 0 {
      EmptyView()
    } else if state.paused {
      ProgressView(value: min(state.elapsed, state.duration), total: state.duration) {
        EmptyView()
      } currentValueLabel: {
        Text(pausedLabel)
      }
      .tint(omsBrand)
      .font(.caption2)
    } else {
      // Anda sozinha até ao fim da música, sem actualizações da app.
      ProgressView(timerInterval: state.startedAt...state.endsAt, countsDown: false) {
        EmptyView()
      } currentValueLabel: {
        EmptyView()
      }
      .tint(omsBrand)
    }
  }
}

struct OmsJamFooter: View {
  let attributes: OmsJamActivityAttributes
  let state: OmsJamActivityAttributes.ContentState

  var body: some View {
    HStack(spacing: 6) {
      if let next = state.nextTitle {
        Text(attributes.nextLabel).font(.caption2.weight(.semibold)).foregroundStyle(omsBrand)
        Text(state.nextArtist.map { "\(next) · \($0)" } ?? next)
          .font(.caption2)
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
      Spacer(minLength: 0)
      if let skip = state.skipLine {
        Label(skip, systemImage: "forward.fill").font(.caption2).foregroundStyle(.secondary).lineLimit(1)
      }
    }
  }
}
#endif
