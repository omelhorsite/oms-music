#!/usr/bin/env bash
# Assina no Mac o APK do site que a CI compilou sem chave (mobile.yml,
# target apk) e põe-no para descarregar, como o PUBLISH=1 do android-apk.sh.
#
#   gh run download <run> -R omelhorsite/oms-music -n unsigned-apk-<code> -D <pasta>
#   bash scripts/mobile/sign-apk.sh <pasta>/oms-music-<code>-unsigned.apk
#
# A chave (docs/android.md) vem de OMS_ANDROID_KEYS (keystore.env com
# OMS_KEYSTORE, OMS_KEYSTORE_PASSWORD, OMS_KEY_ALIAS, OMS_KEY_PASSWORD) e
# nunca aparece no log. Confere-se a impressão digital do certificado antes
# de publicar: um APK com outra chave não instala por cima do antigo.
# Depois: commit de public/app/android.json e ./scripts/publish-osnosite.sh.
set -euo pipefail

UNSIGNED="${1:?uso: sign-apk.sh <apk sem assinatura>}"
META="${UNSIGNED%-unsigned.apk}.json"
[ -f "$UNSIGNED" ] && [ -f "$META" ] || { echo "falta $UNSIGNED ou $META" >&2; exit 1; }
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
SLUG="oms-music"
CERT="C9:7F:01:00:08:DC:1C:29:9C:78:BE:C0:34:88:CE:12:D4:0C:6A:AB:BA:AB:8F:A3:24:8E:42:EC:17:B5:FC:74"
export ANDROID_HOME="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
BT="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
KEYS="${OMS_ANDROID_KEYS:-$HOME/.appstoreconnect/android/keystore.env}"
[ -f "$KEYS" ] || { echo "falta $KEYS (chave de assinatura, docs/android.md)" >&2; exit 1; }

CODE="$(jq -er .versionCode "$META")"
NAME="$(jq -er .versionName "$META")"
REV="$(jq -er .commit "$META")"
OUT="$(dirname "$UNSIGNED")"
FINAL="$OUT/oms-music-$CODE.apk"

ALIGNED="$OUT/.aligned.apk"
"$BT/zipalign" -P 16 -f 4 "$UNSIGNED" "$ALIGNED"
(
  set -a; . "$KEYS"; set +a
  "$BT/apksigner" sign --ks "$OMS_KEYSTORE" --ks-key-alias "$OMS_KEY_ALIAS" \
    --ks-pass env:OMS_KEYSTORE_PASSWORD --key-pass env:OMS_KEY_PASSWORD \
    --out "$FINAL" "$ALIGNED"
)
rm -f "$ALIGNED" "$FINAL.idsig"
GOT="$("$BT/apksigner" verify --print-certs "$FINAL" | sed -n 's/.*certificate SHA-256 digest: //p' | head -1 | tr 'a-f' 'A-F' | sed 's/../&:/g; s/:$//')"
[ "$GOT" = "$CERT" ] || { echo "certificado inesperado: $GOT" >&2; exit 1; }
SIZE="$(wc -c < "$FINAL" | tr -d ' ')"
SHA="$(shasum -a 256 "$FINAL" | cut -d' ' -f1)"
echo "» assinado: $FINAL ($((SIZE / 1048576)) MB, $NAME, versionCode $CODE)"

ASSET="/app/oms-music-$CODE.apk"
echo "» heavy asset $ASSET"
osnosite website "$SLUG" assets push "$FINAL" --path "$ASSET" \
  --content-type application/vnd.android.package-archive >/dev/null
mkdir -p "$REPO/public/app"
cat > "$REPO/public/app/android.json" <<JSON
{
  "versionCode": $CODE,
  "versionName": "$NAME",
  "url": "https://api.osnosite.com/site_assets/$SLUG$ASSET",
  "size": $SIZE,
  "sha256": "$SHA",
  "commit": "$REV"
}
JSON
echo "  public/app/android.json escrito. Falta: commit e ./scripts/publish-osnosite.sh"
