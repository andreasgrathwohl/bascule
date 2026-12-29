# Baut die Apple-Watch-App ins Xcode-Projekt ein. Einmal ausführen: ruby app/ios/uhr/einbauen.rb
# Braucht das Gem xcodeproj. Getrennt gehalten, bis die Uhr-App einmal in Xcode gebaut hat.
require 'fileutils'
require 'xcodeproj'
here = __dir__
root = File.expand_path('../App', here)
project = Xcodeproj::Project.open("#{root}/App.xcodeproj")
abort 'Schon eingebaut.' if project.targets.any? { |t| t.name == 'BasculeWatch' }
app = project.targets.find { |t| t.name == 'App' }

FileUtils.cp_r("#{here}/BasculeWatch", root)
icon = 'Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'
FileUtils.cp("#{root}/App/#{icon}", "#{root}/BasculeWatch/#{icon}")
FileUtils.cp("#{here}/WatchPlugin.swift", "#{root}/App/WatchPlugin.swift")
view = "#{root}/App/CapacitorView.swift"
text = File.read(view).sub(/^(\s+)CAPBridgeViewController\(\)$/, '\1BridgeViewController()')
abort 'CapacitorView.swift sieht anders aus als erwartet.' unless text.include?("BridgeViewController()\n") && text =~ /^\s+BridgeViewController\(\)$/
File.write(view, text)
app.add_file_references([project.main_group.find_subpath('App').new_file('WatchPlugin.swift')])

watch = project.new_target(:application, 'BasculeWatch', :watchos, '10.0', nil, :swift)
# Das Gem verlinkt Foundation über einen festen SDK-Pfad; Swift findet es selbst.
watch.frameworks_build_phase.files.to_a.each { |f| ref = f.file_ref; f.remove_from_project; ref.remove_from_project }
project.frameworks_group.remove_from_project if project.frameworks_group.recursive_children.none? { |x| x.isa == 'PBXFileReference' }
group = project.main_group.new_group('BasculeWatch', 'BasculeWatch')
watch.add_file_references(%w[BasculeWatchApp.swift Model.swift Plan.swift].map { |f| group.new_file(f) })
watch.add_resources([group.new_file('Assets.xcassets')])
group.new_file('Info.plist')
watch.build_configurations.each do |c|
  from = app.build_configurations.find { |x| x.name == c.name }.build_settings
  c.build_settings.merge!(
    'PRODUCT_BUNDLE_IDENTIFIER' => 'app.bascule.pferd.watchkitapp', 'PRODUCT_NAME' => 'BasculeWatch',
    'INFOPLIST_FILE' => 'BasculeWatch/Info.plist', 'GENERATE_INFOPLIST_FILE' => 'NO',
    'SDKROOT' => 'watchos', 'SUPPORTED_PLATFORMS' => 'watchos watchsimulator', 'TARGETED_DEVICE_FAMILY' => '4',
    'SKIP_INSTALL' => 'YES', 'SWIFT_VERSION' => '5.0', 'CODE_SIGN_STYLE' => 'Automatic',
    'ASSETCATALOG_COMPILER_APPICON_NAME' => 'AppIcon', 'LD_RUNPATH_SEARCH_PATHS' => ['$(inherited)', '@executable_path/Frameworks'],
    'MARKETING_VERSION' => from['MARKETING_VERSION'], 'CURRENT_PROJECT_VERSION' => from['CURRENT_PROJECT_VERSION']
  )
  c.build_settings.delete('ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME')
  c.build_settings['DEVELOPMENT_TEAM'] = from['DEVELOPMENT_TEAM'] if from['DEVELOPMENT_TEAM']
end

app.add_dependency(watch)
embed = app.new_copy_files_build_phase('Embed Watch Content')
embed.dst_subfolder_spec = '16'
embed.dst_path = '$(CONTENTS_FOLDER_PATH)/Watch'
embed.add_file_reference(watch.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
project.save
puts 'Eingebaut.'
