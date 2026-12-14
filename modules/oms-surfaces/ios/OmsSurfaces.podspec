Pod::Spec.new do |s|
  s.name           = 'OmsSurfaces'
  s.version        = '1.0.0'
  s.summary        = 'Live Activity da Jam, widgets e CarPlay do OMS Music.'
  s.description    = 'Módulo Expo local: Live Activity (ActivityKit) durante uma Jam, snapshot dos widgets no App Group (WidgetKit) e a cena CarPlay áudio. Cada superfície só liga quando o plugin a declara.'
  s.author         = 'omelhorsite'
  s.homepage       = 'https://omelhorsite.pt'
  s.license        = { :type => 'MIT' }
  s.platforms      = {
    :ios => '16.4'
  }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.frameworks = 'CarPlay', 'WidgetKit'
  s.weak_frameworks = 'ActivityKit'
  s.source_files = "**/*.swift"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
