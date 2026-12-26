#!/bin/bash
# Run only in the isolated GitHub-hosted release job.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "$GITHUB_REF" == refs/heads/main ]]
keychain="${RUNNER_TEMP:?}/chop-signing.keychain-db"
if [[ "$1" == clean ]]; then
  if [[ -f "$keychain" ]]; then security delete-keychain "$keychain"; fi
  exit 0
fi
[[ "$1" == prepare && ! -e "$keychain" ]]
: "${MAC_CERTIFICATE_P12:?}" "${MAC_CERTIFICATE_PASSWORD:?}" "${APPLE_ID:?}" "${APPLE_APP_PASSWORD:?}"
password=$(openssl rand -hex 32)
echo "::add-mask::$password"
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 14400 "$keychain"
security unlock-keychain -p "$password" "$keychain"
# Restrict signing to this disposable keychain on the fresh runner.
security list-keychains -d user -s "$keychain"
cd "$RUNNER_TEMP"
trap 'rm -f chop.p12 DeveloperIDG2CA.cer' EXIT
printf '%s' "$MAC_CERTIFICATE_P12" | base64 -D > chop.p12
security import chop.p12 -k "$keychain" -P "$MAC_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
curl -fsSL --retry 3 https://www.apple.com/certificateauthority/DeveloperIDG2CA.cer -o DeveloperIDG2CA.cer
echo 'f16cd3c54c7f83cea4bf1a3e6a0819c8aaa8e4a1528fd144715f350643d2df3a  DeveloperIDG2CA.cer' | shasum -a 256 -c -
security add-certificates -k "$keychain" DeveloperIDG2CA.cer
security find-identity -v -p codesigning "$keychain" | grep 'Developer ID Application: .* (QYZY3GZC8B)'
xcrun notarytool store-credentials Chop --keychain "$keychain" --team-id QYZY3GZC8B \
  --apple-id "$APPLE_ID" --password "$APPLE_APP_PASSWORD"
