command -v node >/dev/null || exit 3
lab_browser="$HOME/.lab/browser"
export NODE_PATH="/usr/local/lib/node_modules:$lab_browser/node_modules${NODE_PATH:+:$NODE_PATH}"
lab_install_browser() {
  command -v dnf >/dev/null || return 1
  sudo dnf install -y --setopt=install_weak_deps=False \
    alsa-lib at-spi2-atk at-spi2-core atk cairo cups-libs dbus-libs expat glib2 libdrm libX11 libxcb \
    libXcomposite libXdamage libXext libXfixes libxkbcommon libXrandr mesa-libgbm nspr nss pango || return 1
  npm install --prefix "$lab_browser" --no-audit --no-fund playwright-core@1.66.1 || return 1
  node "$lab_browser/node_modules/playwright-core/cli.js" install --only-shell chromium
}
