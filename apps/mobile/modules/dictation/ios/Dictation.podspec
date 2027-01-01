Pod::Spec.new do |s|
  s.name = 'Dictation'
  s.version = '1.0.0'
  s.summary = 'Writes down what you say, on the phone'
  s.author = 'Lab'
  s.homepage = 'https://github.com/terror/lab'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { :path => '.' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
