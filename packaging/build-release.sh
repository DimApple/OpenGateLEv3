#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Node 22 is the supported build environment (Vitest 2/jsdom 25 are pinned).
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (major !== 22 || minor < 12) { console.error("OpenGate requires Node.js 22 LTS (22.12 or newer within 22.x) to build. Current: " + process.version); process.exit(1); }'
# Build-time tools only; none are required by installed OpenGate.
case "${1:-all}" in all|linux|win32) target="${1:-all}";; *) echo 'Usage: bash packaging/build-release.sh [all|linux|win32]' >&2; exit 2;; esac
if [[ "$target" != win32 ]]; then
  command -v flatpak >/dev/null; command -v flatpak-builder >/dev/null
fi
# Repair the inherited RC1 lockfile with the pinned PDF dependency before clean install.
npm install --package-lock-only --ignore-scripts --save-exact pdf-lib@1.17.1 --no-audit --no-fund
npm ci --no-audit --no-fund
npm run typecheck
npm test -- --dir src
npm run build
mkdir -p release
if [[ "$target" != linux ]]; then
  node desktop/package.mjs win32
  # Fail before NSIS generation if its configured shortcut target is absent.
  node --input-type=commonjs -e 'const fs=require("node:fs"); const c=JSON.parse(fs.readFileSync("packaging/windows.json","utf8")); const p="desktop-build/OpenGate-Levi-Edition-win32-x64/"+c.win.executableName+".exe"; if (!fs.existsSync(p)) throw new Error("Windows installer target missing: "+p); console.log("Verified Windows executable: "+p);'
  env npm_config_allow_git=all npx --yes electron-builder@26.0.12 --win nsis --x64 --publish never --prepackaged desktop-build/OpenGate-Levi-Edition-win32-x64 --config packaging/windows.json
  find release -maxdepth 1 -name '*.exe' -size +1M | grep -q .
fi
if [[ "$target" != win32 ]]; then
  node desktop/package.mjs linux
  flatpak remote-add --user --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
  flatpak install --user -y flathub org.freedesktop.Platform//25.08 org.freedesktop.Sdk//25.08 org.electronjs.Electron2.BaseApp//25.08
  mkdir -p packaging/payload
  cp -a desktop-build/OpenGate-Levi-Edition-linux-x64/. packaging/payload/
  cp public/icons/icon-192.png packaging/opengate.png
  flatpak-builder --user --force-clean --arch=x86_64 --repo=release/flatpak-repo packaging/flatpak-build packaging/io.github.opengate.LeviEdition.json
  flatpak build-bundle --runtime-repo=https://flathub.org/repo/flathub.flatpakrepo release/flatpak-repo release/OpenGate-Levi-Edition-1.0.2-x86_64.flatpak io.github.opengate.LeviEdition
  test -s release/OpenGate-Levi-Edition-1.0.2-x86_64.flatpak
fi
find release -maxdepth 1 -type f \( -name '*.exe' -o -name '*.flatpak' \) -exec sha256sum {} +
