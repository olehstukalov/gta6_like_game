# Costa Lucena LAN play

Run `./lan/start.sh` from the repo on a trusted private network with Node and npm, Godot 4.7.2 in ~/Applications and the game imported. It starts a login-session service on the current en0 IPv4 address and prints the access code. Repeat after a reboot, login or Wi-Fi address change. Stop with `launchctl remove local.lucena.play`. To rotate the code, stop, remove .vite/luke-https/play-code and restart. Keep the key and code private.

Clients open the displayed URL in a desktop browser, enter the code and click Play. A self-signed certificate is used by default. Verify the host and certificate before connecting. The host must stay awake. One controller is allowed. The guest uses a shared LAN save separate from the desktop save. The game opens on demand, streams JPEG frames and stereo audio and shuts down 30 seconds after disconnect. Escape releases the pointer. Click the game after closing a menu to recapture it. Closing the tab disconnects.

Run `./lan/package-mac.sh` to build dist/Costa-Lucena-Mac.zip for the download button. It contains the project, a launcher and the universal Godot application. This is a development package, without independent notarization. Extract everything and open Play.command, or import Game/project.godot in the included editor and press F5. The first launch imports assets.
