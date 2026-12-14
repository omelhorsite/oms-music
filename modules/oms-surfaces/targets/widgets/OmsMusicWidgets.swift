// Extensão WidgetKit do OMS Music (alvo OmsMusicWidgets, gerado no prebuild
// por modules/oms-surfaces/app.plugin.js). Não editar a cópia em ios/: a
// fonte é modules/oms-surfaces/targets/widgets.
//
// O plugin liga as partes por condições de compilação:
//  - OMS_WIDGETS_HOME   widget "A tocar" (precisa do App Group);
//  - OMS_LIVE_ACTIVITY  Live Activity da Jam (não precisa do App Group).
import SwiftUI
import WidgetKit

let omsBrand = Color(red: 0x66 / 255, green: 0x00 / 255, blue: 0x90 / 255)

@main
struct OmsMusicWidgetsBundle: WidgetBundle {
  @WidgetBundleBuilder
  var body: some Widget {
    #if OMS_WIDGETS_HOME
    OmsNowPlayingWidget()
    #endif
    #if OMS_LIVE_ACTIVITY
    OmsJamLiveActivity()
    #endif
  }
}

extension View {
  /// containerBackground é obrigatório a partir do iOS 17; antes não existe.
  @ViewBuilder
  func omsWidgetBackground(_ color: Color) -> some View {
    if #available(iOSApplicationExtension 17.0, *) {
      containerBackground(color, for: .widget)
    } else {
      background(color)
    }
  }
}
