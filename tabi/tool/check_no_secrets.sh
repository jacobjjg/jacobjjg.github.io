#!/usr/bin/env bash
# Fails if anything that looks like an API key is committed. Run from tabi/.
set -euo pipefail
pattern='(sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|ek_[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.)'
if grep -RInE "$pattern" --include='*.dart' --include='*.json' --include='*.plist' --include='*.swift' \
     --include='*.yaml' --include='*.yml' --include='*.xcconfig' --include='*.md' \
     --exclude-dir=.dart_tool --exclude-dir=build --exclude-dir=research . ; then
  echo "Possible secret found. Keys belong in the iOS Keychain (Settings in the app), never in the repo." >&2
  exit 1
fi
echo "No secrets found."
