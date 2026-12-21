#!/bin/sh
# Launch the Godot game. Usage: godot/run.sh   (set GODOT=/path/to/Godot to override)
GODOT="${GODOT:-$HOME/Applications/Godot.app/Contents/MacOS/Godot}"
cd "$(dirname "$0")/.." && exec "$GODOT" --path godot "$@"
