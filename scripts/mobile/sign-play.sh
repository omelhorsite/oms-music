#!/usr/bin/env bash
set -euo pipefail
AAB="${1:?Indica o AAB}"
KEYS="${OMS_ANDROID_KEYS:-$HOME/.config/oms-music-publish/play-upload.p12}"
PASS_FILE="${OMS_ANDROID_PASS_FILE:-$HOME/.config/oms-music-publish/play-upload.pass}"
[ -s "$KEYS" ] && [ -s "$PASS_FILE" ] && [ -s "$AAB" ] || exit 1
if unzip -Z1 "$AAB" | grep -Ei '^META-INF/[^/]+\.(RSA|DSA|EC|SF)$' >/dev/null; then
  echo 'O AAB já contém uma assinatura' >&2
  exit 1
fi
jarsigner -keystore "$KEYS" -storetype PKCS12 -storepass:file "$PASS_FILE" "$AAB" music-upload
jarsigner -J-Duser.language=en -verify "$AAB" 2>&1 | grep "jar verified" >/dev/null || { echo "o AAB não está assinado" >&2; exit 1; }
keytool -J-Duser.language=en -printcert -jarfile "$AAB" | grep -F 'SHA256: 17:56:FE:04:5F:D4:44:18:AF:87:26:2F:10:61:A6:E8:CA:25:B0:51:ED:55:01:AE:09:E1:9A:BF:2D:22:04:C9' >/dev/null || {
  echo "O AAB não está assinado com a chave de upload do OMS Music" >&2; exit 1
}
