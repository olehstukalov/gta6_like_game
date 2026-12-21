#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
mkdir -p .vite/luke-https
if [ ! -f .vite/luke-https/server.pem ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj '/CN=localhost' -keyout .vite/luke-https/server.key -out .vite/luke-https/server.pem
fi
if [ ! -d lan/node_modules/ws ]; then npm --prefix lan ci --no-fund --no-audit; fi
if launchctl list local.lucena.play >/dev/null 2>&1; then
  launchctl remove local.lucena.play
  sleep 1
fi
launchctl submit -l local.lucena.play -o /tmp/lucena-lan.log -e /tmp/lucena-lan.err -- "$(command -v node)" "$PWD/lan/server.mjs"
sleep 1
echo "https://$(scutil --get LocalHostName).local:8443/"
printf 'Access code: '; cat .vite/luke-https/play-code; echo
