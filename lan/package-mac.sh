#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
base="$tmp/Costa Lucena"
mkdir -p "$base/Game"
ditto "${GODOT_APP:-$HOME/Applications/Godot.app}" "$base/Godot.app"
rsync -a --exclude=.godot --exclude=.gitignore --exclude=old/ godot/ "$base/Game/"
curl -fsSL https://raw.githubusercontent.com/godotengine/godot/4.7.2-stable/LICENSE.txt -o "$base/Godot-LICENSE.txt" || curl -fsSL https://raw.githubusercontent.com/godotengine/godot/master/LICENSE.txt -o "$base/Godot-LICENSE.txt"
cat > "$base/Play.command" <<'PLAY'
#!/bin/bash
set -eu
cd "$(dirname "$0")"
engine="$PWD/Godot.app/Contents/MacOS/Godot"
if [ ! -e Game/.godot/global_script_class_cache.cfg ]; then
  echo 'Preparing game assets for the first launch…'
  "$engine" --headless --path Game --import
fi
if [ "$(uname -m)" = x86_64 ]; then
  exec "$engine" --path Game --rendering-driver vulkan
fi
exec "$engine" --path Game
PLAY
chmod +x "$base/Play.command"
printf '%s\n' 'Extract the whole folder, then double-click Play.command. The first run imports game assets.' 'If macOS blocks the launcher, open the bundled Godot app, import Game/project.godot and press F5.' 'Keep the engine and Game together. The game runs locally without the streaming host.' > "$base/Read me.txt"
ditto -c -k --keepParent "$base" "$tmp/Costa-Lucena-Mac.zip"
mv "$tmp/Costa-Lucena-Mac.zip" dist/
