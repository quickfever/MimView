# MimView

An automatic kinetic local-folder photo gallery for Windows. Select any local folder (or drag a folder from Windows Explorer onto the window) and watch your photographs emerge continuously in 3D depth, drift across counter-moving panoramic filmstrips, or open in a searchable contact wall—100% locally with zero uploads.

## Screenshots

[![MimView Screenshot 1](https://i.ibb.co/r261JWNN/chrome-95vt-Lll-AAT.jpg)](https://ibb.co/YBkqGrww)

[![MimView Screenshot 2](https://i.ibb.co/hRz9Zt0V/chrome-7-El-Noin-NYd.jpg)](https://ibb.co/bg9m28tX)

## Download a Windows `.exe` via GitHub Actions

Once you push this repository to GitHub (on the `main` or `master` branch):

1. Open your repository on GitHub and click the **Actions** tab.
2. Open the **Build Windows EXE** workflow run (it starts automatically on push, or you can click **Run workflow** manually).
3. Scroll down to **Artifacts** and download **MimView-Windows-EXE**, which contains:
   - `MimView Setup 1.0.0.exe` — standard Windows installer with Desktop & Start Menu shortcuts.
   - `MimView-1.0.0-Portable.exe` — standalone portable `.exe` you can double-click directly.

### Publishing a GitHub Release

Push a version tag (for example `v1.0.0`) to automatically publish both `.exe` files to your repository's **Releases** page:

```bash
git tag v1.0.0
git push origin v1.0.0
```

## Local Development

```bash
npm install
npm run dev
```
