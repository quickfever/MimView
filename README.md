<div align="center">

# MimView

**An automatic, local-first kinetic photo gallery for Windows.**

Point MimView at any local folder—or drag a folder straight from Windows Explorer—and watch your photographs emerge continuously in 3D depth or stream across counter-moving panoramic filmstrips at 60fps.

![Windows x64](https://img.shields.io/badge/Windows-64--bit-08080A?style=flat-square&logo=windows&logoColor=F2B705)
![100% Local](https://img.shields.io/badge/Privacy-100%25_Local-08080A?style=flat-square&labelColor=16161C&color=F2B705)
![Tauri v2 + React](https://img.shields.io/badge/Built_with-Tauri_v2_%2B_React-08080A?style=flat-square&labelColor=16161C&color=F2B705)

</div>

---

## Demo

https://github.com/user-attachments/assets/d4bac5e9-bc9f-432c-8857-3d8959459c2b

---

## Viewing Modes

- **Depth Emerge** — Photographs spawn deep in a darkroom 3D field and glide forward out of the screen toward you in staggered lanes. Hover any frame to slow the stream and inspect it, or use the mouse wheel to scrub forward and backward through depth.
- **Drift Stream** — Three counter-moving horizontal filmstrips continuously auto-rotate through every photograph in your folder without repeats or manual clicking. Hover any row to pause just that lane while the others keep flowing.
- **Contact Wall** — A responsive masonry contact sheet with instant filename search, subfolder tabs, sorting (Newest, Filename, File Size), and a Saved Only filter for reviewing favorites.

## Highlights

- **100% Private & Offline** — Reads images directly from your local Windows folders (including nested subfolders) with bundled offline fonts. Nothing is ever uploaded.
- **Full Original Image Quality** — Streams untouched originals straight from disk in the desktop app via Tauri v2 with zero lossy re-encoding or thumbnail downscaling.
- **Lightweight & Fast (~3–8 MB EXE)** — Built on Tauri v2 + Windows WebView2 instead of bundled Chromium, paired with offscreen pre-decoding, lazy URL windowing, memoized cards, and fixed GPU-composited DOM pools for smooth 60fps playback.
- **Drag-and-Drop Ready** — Drop any folder or set of photos straight from Windows Explorer onto the window.
- **High-Resolution Lightbox** — Click any moving photo to inspect it full-frame with zoom, slideshow playback, neighbor pre-decoding, and one-key favorite curation.
- **Fullscreen Exhibition Mode** — Controls automatically fade away after 3.5 seconds of mouse stillness for an unobstructed display.

---

## Controls & Shortcuts

| Control | Action |
| :--- | :--- |
| `Space` | Pause or resume automatic movement (or slideshow in Lightbox) |
| `Mouse Wheel` | Scrub forward or backward through 3D depth |
| `Hover Frame / Row` | Hold a photograph or filmstrip lane steady to inspect |
| `Click Frame` | Open high-resolution Lightbox |
| `S` | Shuffle photograph order |
| `←` / `→` | Navigate previous / next photo in Lightbox |
| `F` | Save or unsave current photo to Favorites (in Lightbox) |
| `Esc` | Close Lightbox |

---

## Download for Windows

Download the latest build from the **[Releases](../../releases)** page (or from the **Actions** tab → **Build Windows EXE** → **Artifacts**):

- **`MimView_<version>_x64-setup.exe`** — Lightweight Tauri v2 Windows installer (~3–8 MB) with Start Menu and Desktop shortcuts.
- **`MimView-<version>-Portable.exe`** — Standalone `.exe` you can double-click and run immediately with no installation (uses Windows WebView2, preinstalled on Windows 11 and modern Windows 10).

> **Windows SmartScreen note:** Because these community builds are not signed with a paid Microsoft code-signing certificate, Windows Defender may display a *"Windows protected your PC"* prompt on first launch. Click **More info → Run anyway** to open MimView.

---

## Publishing a New Windows Release

You can build and publish a versioned Windows release directly on GitHub with no local build tools required:

1. Open the **Actions** tab → **Build Windows EXE** → click **Run workflow**.
2. Enter a **Release tag** (e.g. `v1.0.1`) and optional **Release title** and **Release notes**.
3. Click **Run workflow** — GitHub automatically stamps the version onto both `.exe` files, creates the release, and attaches the installer and portable build on your **Releases** page.

*(Leaving the tag blank builds and uploads the `.exe` files as workflow artifacts only. Pushing a git tag like `v1.0.1` also publishes a release automatically.)*

---

## Local Development

```bash
npm install
npm run dev
```

To run the Tauri v2 desktop app or build a Windows `.exe` locally on a Windows machine (requires [Rust](https://rustup.rs/)):

```bash
npm run tauri dev
npm run dist:win
```
