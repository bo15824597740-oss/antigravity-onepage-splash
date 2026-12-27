# Antigravity Onepage Boot Splash

An Apple iOS 27 (`MacintoshSkeletal`) & Apple Keynote prismatic line-art inspired fullscreen boot splash animation for **Antigravity**, featuring:

- **Live Cloud Preview (GitHub Pages)**: <https://bo15824597740-oss.github.io/antigravity-onepage-splash/>
- **Opening (`0.22s – 2.25s`)**: Prismatic 12-petal wireframe bloom around a 3D liquid-metal orbital ring that folds & morphs into a glowing tilted capsule pen tip.
- **Handwriting (`2.25s – 9.45s`)**: 60fps variable-width 3D liquid-metal cylindrical cursive strokes spelling **`welcome Onepage`** using uniform cubic B-splines and vertical-slowdown rhythm, finished with a masked specular sheen sweep.
- **Finale (`9.45s – 12.10s`)**: Concentric prismatic rainbow contour arcs converge into the official **Antigravity** logo with a breathing cobalt-violet studio halo, then fade smoothly into the Antigravity desktop window.
- **Zero-Flash Windows Launcher**: `launcher/Launcher.cs` hosts an isolated Edge/Chrome kiosk fullscreen layer over an obsidian black WinForms safety curtain, launches `Antigravity.exe` in the background, keeps the splash topmost until complete (or `Esc`/click skip), and never modifies `Antigravity.exe` or `config.json`.

## Rebuild & Install Locally (Windows)

```powershell
# 1. Regenerate splash.html and docs/index.html
node launcher/build-splash.mjs

# 2. Compile OnepageHelloLauncher.exe, back up & update Desktop shortcut
powershell -NoProfile -ExecutionPolicy Bypass -File .\launcher\install-shortcut.ps1

# Restore original Desktop shortcut anytime:
powershell -NoProfile -ExecutionPolicy Bypass -File .\launcher\restore-shortcut.ps1
```
