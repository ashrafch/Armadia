Pod::Spec.new do |s|
  s.name           = 'Cutout'
  s.version        = '1.0.0'
  s.summary        = 'On-device foreground extraction for Armadia'
  s.description    = 'Extracts the foreground subject of a photo with Apple Vision.'
  s.license        = 'MIT'
  s.author         = 'Armadia'
  s.homepage       = 'https://github.com/ashrafch/Armadia'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
