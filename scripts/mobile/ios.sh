#!/usr/bin/env bash
# Executado num Mac efémero do GitHub. Só recebe o perfil desta app.
set -euo pipefail
umask 077
: "${RUNNER_TEMP:?}" "${MUSIC_PROFILE_B64:?}" "${MUSIC_P12_B64:?}" "${MUSIC_P12_PASSWORD:?}"
TEAM=6FYT6632J8
APP=pt.omelhorsite.music
D="$(mktemp -d "$RUNNER_TEMP/music.XXXXXX")"
KC="$D/music.keychain-db"
cleanup() {
  security delete-keychain "$KC" >/dev/null 2>&1 || true
  rm -rf "$D"
}
trap cleanup EXIT
printf %s "$MUSIC_PROFILE_B64" | base64 -D > "$D/music.mobileprovision"
printf %s "$MUSIC_P12_B64" | base64 -D > "$D/music.p12"
unset MUSIC_PROFILE_B64 MUSIC_P12_B64
security cms -D -i "$D/music.mobileprovision" > "$D/profile.plist"
key() { /usr/libexec/PlistBuddy -c "Print :$1" "$D/profile.plist"; }
test "$(key Entitlements:application-identifier)" = "$TEAM.$APP"
test "$(key Entitlements:get-task-allow)" = false
UUID="$(key UUID)"
PROFILE="$(key Name)"
PROFILE_DIR="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
mkdir -p "$PROFILE_DIR"
cp "$D/music.mobileprovision" "$PROFILE_DIR/$UUID.mobileprovision"
if [[ "${OMS_IOS_WIDGETS:-}" =~ ^(1|true)$ || "${OMS_IOS_LIVE_ACTIVITY:-}" =~ ^(1|true)$ ]]; then
  printf %s "${MUSIC_WIDGETS_PROFILE_B64:?}" | base64 -D > "$D/widgets.mobileprovision"
  security cms -D -i "$D/widgets.mobileprovision" > "$D/widgets.plist"
  widget_key() { /usr/libexec/PlistBuddy -c "Print :$1" "$D/widgets.plist"; }
  test "$(widget_key Entitlements:application-identifier)" = "$TEAM.$APP.widgets"
  test "$(widget_key Entitlements:get-task-allow)" = false
  WIDGET_PROFILE="$(widget_key Name)"
  export WIDGET_PROFILE
  cp "$D/widgets.mobileprovision" "$PROFILE_DIR/$(widget_key UUID).mobileprovision"
fi
unset MUSIC_WIDGETS_PROFILE_B64
PASS="$(openssl rand -hex 32)"
security create-keychain -p "$PASS" "$KC"
security set-keychain-settings -lut 7200 "$KC"
security unlock-keychain -p "$PASS" "$KC"
security import "$D/music.p12" -k "$KC" -P "$MUSIC_P12_PASSWORD" -T /usr/bin/codesign -T /usr/bin/security
unset MUSIC_P12_PASSWORD
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$PASS" "$KC" >/dev/null
security list-keychains -d user -s "$KC"
export PROFILE TEAM
# Assign profiles only to the corresponding signed targets.
bundle exec ruby -rxcodeproj -e '
  project = Xcodeproj::Project.open(Dir["ios/*.xcodeproj"].fetch(0))
  apps = project.targets.select { |target| target.product_type == "com.apple.product-type.application" }
  abort unless apps.one?
  profiles = { apps.first => ENV.fetch("PROFILE") }
  widgets = project.targets.select { |t| t.name == "OmsMusicWidgets" && t.product_type == "com.apple.product-type.app-extension" }
  if ENV["WIDGET_PROFILE"]
    abort unless widgets.one?
    profiles[widgets.first] = ENV.fetch("WIDGET_PROFILE")
  else
    abort unless widgets.empty?
  end
  profiles.each do |target, profile|
    target.build_configurations.each do |config|
      config.build_settings.merge!({"CODE_SIGN_STYLE" => "Manual", "DEVELOPMENT_TEAM" => ENV.fetch("TEAM"),
        "CODE_SIGN_IDENTITY" => "Apple Distribution", "PROVISIONING_PROFILE_SPECIFIER" => profile})
    end
  end
  project.save'
WS=(ios/*.xcworkspace)
SCHEME="$(basename "${WS[0]}" .xcworkspace)"
/usr/libexec/PlistBuddy -c 'Set :CFBundleVersion $(CURRENT_PROJECT_VERSION)' "ios/$SCHEME/Info.plist"
VERSION="$(bun -p 'require("./package.json").version')"
ARCHIVE="$D/Music.xcarchive"
archive() {
  xcodebuild -quiet -workspace "${WS[0]}" -scheme "$SCHEME" -configuration Release \
    -destination 'generic/platform=iOS' -derivedDataPath "$D/dd" -archivePath "$ARCHIVE" \
    MARKETING_VERSION="$VERSION" CURRENT_PROJECT_VERSION="$OMS_IOS_BUILD_NUMBER" archive
}
archive || archive
PLISTS=("$ARCHIVE"/Products/Applications/*.app/Info.plist)
for pair in "CFBundleIdentifier=$APP" "CFBundleVersion=$OMS_IOS_BUILD_NUMBER" "CFBundleShortVersionString=$VERSION"; do
  test "$(/usr/libexec/PlistBuddy -c "Print :${pair%%=*}" "${PLISTS[0]}")" = "${pair#*=}"
done
bundle exec ruby -rxcodeproj -e '
  profiles = { "pt.omelhorsite.music" => ENV.fetch("PROFILE") }
  profiles["pt.omelhorsite.music.widgets"] = ENV["WIDGET_PROFILE"] if ENV["WIDGET_PROFILE"]
  Xcodeproj::Plist.write_to_path({
    "method" => "app-store-connect", "destination" => "export", "teamID" => ENV.fetch("TEAM"),
    "signingStyle" => "manual", "signingCertificate" => "Apple Distribution",
    "provisioningProfiles" => profiles,
    "manageAppVersionAndBuildNumber" => false }, ARGV[0])' "$D/options.plist"
xcodebuild -exportArchive -archivePath "$ARCHIVE" -exportPath "$RUNNER_TEMP/music-export" -exportOptionsPlist "$D/options.plist"
IPA=("$RUNNER_TEMP"/music-export/*.ipa)
test -s "${IPA[0]}"
echo "MUSIC_IPA=${IPA[0]}" >> "$GITHUB_ENV"
