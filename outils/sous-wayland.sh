#!/usr/bin/env bash
# Lance une commande dans une session Wayland sans écran, comme xvfb-run pour X11 :
#   bash outils/sous-wayland.sh npm run parcours
# GNOME et KDE ouvrent une session Wayland par défaut, et des fenêtres s'y comportent autrement.
set -euo pipefail
command -v weston >/dev/null || { echo "Il manque weston : sudo apt install weston" >&2; exit 1; }

XDG_RUNTIME_DIR=$(mktemp -d); chmod 700 "$XDG_RUNTIME_DIR"
export XDG_RUNTIME_DIR XDG_SESSION_TYPE=wayland WAYLAND_DISPLAY=wayland-etabli
unset DISPLAY
weston --backend=headless-backend.so --socket="$WAYLAND_DISPLAY" --width=1600 --height=1000 --idle-time=0 >"$XDG_RUNTIME_DIR/weston.log" 2>&1 &
weston=$!
trap 'kill $weston 2>/dev/null || true; wait $weston 2>/dev/null || true; rm -rf "$XDG_RUNTIME_DIR"' EXIT
for _ in $(seq 50); do [ -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" ] && break; sleep 0.1; done
[ -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" ] || { cat "$XDG_RUNTIME_DIR/weston.log" >&2; exit 1; }
"$@"
