# 📁 phone-transfer · 手机传文件

Scan a QR code shown on your PC, send files from your phone over the LAN — **no app, no account, no cloud**. Files land in one fixed folder; images get a preview gallery; the QR code can live on your desktop wallpaper.

手机扫电脑上的二维码，局域网直传文件——**手机不用装 App、不用账号、不用云**。文件固定存到一个文件夹，图片有缩略图预览，二维码还能贴到桌面背景右上角。

![wallpaper](docs/wallpaper-qr.jpg)

## Quick start（Windows）

Prerequisites: **Node.js ≥ 20** (https://nodejs.org). Python 3 + Pillow is only needed for the wallpaper QR.

```powershell
git clone https://github.com/lunkun126-prog/phone-transfer.git
cd phone-transfer
npm install
node server.js
```

Then: phone on the same Wi-Fi → scan the QR code generated on the Desktop → choose files → 发送. Done.

```powershell
.\setup.ps1   # one-click: npm install + Desktop shortcut + autostart + launch
```

## Features

- **QR to browser** — no phone app, no token. The server picks your real LAN IP (skips WSL/ZeroTier/Tailscale) and writes `手机传文件-扫码上传.png` + a `.url` shortcut to the Desktop on every start.
- **Fixed folder** — `PHONE_DIR` env var, default `D:\手机传文件` (Windows). Same-named files get ` (1)`, ` (2)` suffixes, never overwritten.
- **Image preview gallery** — JPG/PNG/GIF/WebP/BMP/AVIF/SVG **and HEIC/HEIF** (server-side converted to JPEG via `heic-convert`, cached in `PHONE_DIR/.preview/`) as thumbnails (lazy-loaded), click to view full-screen. Video and other files stay in a list. Tabs: 全部 / 图片预览 / 其他文件.
- **PC → phone** — drop a file into the folder, hit 刷新列表 on the phone, tap to download.
- **Delete** — per-file delete button in the list.
- **Wallpaper QR** — `make_wallpaper.py` pastes the QR into the top-right corner of your current wallpaper and sets it. The server re-runs it in the background on every start (Python + Pillow required, failure never breaks uploads).
- **Autostart** — `setup.ps1` adds a hidden Startup shortcut; the server uses ~55 MB RAM and 0% CPU while idle.

## Configuration

| Env var | Default | Meaning |
|---|---|---|
| `PHONE_DIR` | `D:\手机传文件` (Windows) / `~/手机传文件` fallback via `process.env.PHONE_DIR` | Upload destination folder |
| `PHONE_PORT` | `8080` | Preferred port; falls back to the next free port if busy |

On non-Windows, set `PHONE_DIR=/path/to/folder` explicitly — the default is a Windows path.

## API

| Endpoint | Method | Description |
|---|---|---|
| `/` | GET | Upload + gallery page |
| `/upload` | POST | Multipart `files` (multiple) → `{"saved": [...]}` |
| `/list` | GET | JSON list, newest first |
| `/preview?name=` | GET | Image only, `Content-Disposition: inline` |
| `/download?name=` | GET | Any file, `attachment` |
| `/delete?name=` | DELETE | Delete a file |

## Docs

- **[AGENTS.md](AGENTS.md)** — step-by-step guide written for AI agents (Claude/Codex/etc.): exact commands, verification, autostart, wallpaper, API, troubleshooting. Give an agent this file and it can install and verify with zero guessing.
- `setup.ps1` — Windows one-click installer (also creates shortcuts; idempotent).

## Tests

```powershell
curl http://127.0.0.1:8080/                                  # 200
curl -F "files=@test.txt;filename=test.txt" http://127.0.0.1:8080/upload
curl http://127.0.0.1:8080/list
curl -o nul -w "%{http_code} %{content_type}" "http://127.0.0.1:8080/preview?name=test.png"
```

## License

MIT
