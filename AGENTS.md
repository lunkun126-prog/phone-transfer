# AGENTS.md — for AI agents installing / using phone-transfer

> **Read this first. Do exactly what it says, in order. Verify after each step. Do not improvise.**
> Repo: https://github.com/lunkun126-prog/phone-transfer — a tiny Node HTTP server (zero deps except `qrcode`).
> It serves a Chinese upload page on the LAN; uploads land in ONE fixed folder; images get a preview gallery.

## 0. Hard rules (learned from real failures)

1. **Kill the server with CIM, not `Get-Process`.** PowerShell `Get-Process` has **no** `CommandLine` property — filtering on it silently matches nothing and the old process keeps port 8080, the new one falls back to 8081/8082.
   ```powershell
   Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.js' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
   ```
2. **Never trust "it started".** Always verify: `curl http://127.0.0.1:8080/` → HTTP 200, and a real upload round-trip (see §5).
3. **The QR encodes the LAN IP, not 127.0.0.1.** If the phone can't open it, the PC and phone are on different networks (or Windows Firewall blocked Node). Allow **Private** networks.
4. **Multipart parsing is already fixed** — do not "simplify" `parseMultipart` back to `Buffer.split` (Buffers have no `.split`).
5. **Do not edit `server.js` while it runs** and then claim the change works — restart first.
6. **HEIC/HEIF preview goes through `heic-convert`**, not the browser: `/preview` converts to JPEG (cached in `PHONE_DIR/.preview/`, keyed by `name.mtime.size`). Video still cannot preview — it stays in 「其他文件」. Do not add `heic` to the plain MIME map.
7. On Windows, paths with Chinese characters break some native tools (OpenCV `imread` returns empty). Copy to an ASCII temp name before decoding/verifying with native tools.

## 1. Prerequisites

| Need | Check | Install |
|---|---|---|
| Node.js ≥ 20 | `node --version` (need ≥ 20) | https://nodejs.org (LTS) |
| git | `git --version` | https://git-scm.com |
| Python 3 + Pillow (wallpaper QR only) | `python -c "from PIL import Image"` | `pip install Pillow` |

Node is the only hard requirement. Without Python the upload page still works; the wallpaper step is skipped silently.

## 2. Install (Windows PowerShell)

```powershell
git clone https://github.com/lunkun126-prog/phone-transfer.git
cd phone-transfer
npm install
```

Then start the server:

```powershell
node server.js
# or hidden (no console window):
wscript.exe start-hidden.vbs
```

Expected log lines (in `server.log` when launched via the `.vbs`):

```
手机传文件已启动: http://192.168.x.x:8080/  ->  D:\手机传文件
二维码: C:\Users\<you>\Desktop\手机传文件-扫码上传.png
壁纸二维码已刷新（后台）
```

### Non-Windows (macOS / Linux)

```bash
git clone https://github.com/lunkun126-prog/phone-transfer.git
cd phone-transfer && npm install
PHONE_DIR="$HOME/phone-files" PHONE_PORT=8080 node server.js
```

The default `D:\手机传文件` is a Windows path. Always set `PHONE_DIR` explicitly off Windows.

## 3. Configuration

| Env var | Default | Notes |
|---|---|---|
| `PHONE_DIR` | `D:\手机传文件` | Upload folder. Created automatically. Same-name files → `name (1).ext`. |
| `PHONE_PORT` | `8080` | If busy, server takes the next free port — the QR/log show the real one. |

## 4. Autostart + Desktop shortcuts (Windows)

One command does everything (idempotent):

```powershell
.\setup.ps1
```

It runs `npm install`, creates `手机传文件.lnk` on the Desktop and in
`%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\` (both hidden via `start-hidden.vbs`),
then launches the server. To undo autostart, delete the Startup shortcut. To stop the server, kill it with the CIM command in §0.1.

## 5. Verify (do all four, report actual output)

```powershell
# 1. Page loads
curl.exe -s -o nul -w "GET / HTTP %{http_code}`n" http://127.0.0.1:8080/

# 2. Upload round-trip
Set-Content test.txt "hello" -Encoding UTF8
curl.exe -s -F "files=@test.txt;filename=test.txt" http://127.0.0.1:8080/upload   # expect {"saved":["test.txt"]}
Get-ChildItem $env:PHONE_DIR -ErrorAction SilentlyContinue; Get-ChildItem 'D:\手机传文件' | Select Name,Length
curl.exe -s "http://127.0.0.1:8080/download?name=test.txt"                          # expect: hello
Remove-Item test.txt

# 3. Image preview
python -c "from PIL import Image; Image.new('RGB',(400,300),(255,0,0)).save('t.png')"
curl.exe -s -F "files=@t.png;filename=t.png" http://127.0.0.1:8080/upload
curl.exe -s -o nul -w "preview %{http_code} %{content_type}`n" "http://127.0.0.1:8080/preview?name=t.png"  # expect 200 image/png
Remove-Item t.png

# 4. QR decodes to the LAN URL (OpenCV)
Copy-Item "$env:USERPROFILE\Desktop\手机传文件-扫码上传.png" qr.png
python -c "import cv2; print(cv2.QRCodeDetector().detectAndDecode(cv2.imread('qr.png'))[0])"
Remove-Item qr.png
```

If any step fails, fix before reporting success. Port numbers above assume 8080; read the real port from `server.log` if it fell back.

## 6. Using it (human-facing)

- **Phone → PC:** same Wi-Fi → scan Desktop QR (or open `手机传文件-打开网页.url`) → 📂 选择文件 → ⬆ 发送. No file selected → 发送 prompts `⚠️ 先选文件`. Files land in `PHONE_DIR`.
- **PC → phone:** drop files into `PHONE_DIR` → phone taps 🔄 刷新列表 → tap a file to download.
- **Images:** thumbnails grid (lazy-loaded), tap to view full-screen. Tabs: 全部 / 🖼 图片预览 / 其他文件.
- **Delete:** red 删除 button in the file list.
- **Wallpaper QR:** on every start the server re-runs `make_wallpaper.py` in the background: QR pasted top-right (302px, 24px margin) of the *current* wallpaper → `wallpaper-qr.jpg` → set as desktop background. Manual: `python make_wallpaper.py` (`--no-set` to only write the file).

## 7. API

| Endpoint | Method | Description |
|---|---|---|
| `/` | GET | Upload + gallery page (HTML, `Cache-Control: no-store`) |
| `/upload` | POST | Multipart, field name `files`, multiple files → `{"saved": ["name", ...]}` |
| `/list` | GET | `[{name, size, mtime}]`, newest first |
| `/preview?name=` | GET | Images (jpg/jpeg/png/gif/webp/bmp/avif/svg inline; heic/heif → JPEG via `heic-convert`, cached) |
| `/download?name=` | GET | Any file, `attachment`, UTF-8 filename |
| `/delete?name=` | DELETE | Delete one file → `{"ok":true}` |

All file names are sanitized (`basename` + strip `<>:"/\|?*` and control chars) and `..` is rejected. Upload bodies are buffered in memory — fine for phone photos/videos, not for multi-GB files.

## 8. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Page opens but 发送 does nothing | No file selected yet (button is disabled by design) — select a file first. |
| Phone can't open QR URL | Different Wi-Fi, or Windows Firewall: allow Node.js on **Private** networks. Check `server.log` IP matches the phone's subnet. |
| New server on 8081/8082 | Old `node server.js` still holds 8080 — kill via CIM (§0.1), restart. |
| Upload returns empty / server dies | Stale `server.js` — `node --check server.js`, restart. |
| `preview` 404 for `.mp4` | By design — video is not previewable. `.heic` 404 means `heic-convert` failed (check `npm ls heic-convert`). |
| Desktop QR stale after IP change | Restart the server; QR + wallpaper regenerate automatically. |
| Wallpaper not updated | `python -c "from PIL import Image"` fails → `pip install Pillow`. Run `python make_wallpaper.py` manually and read its error. |
| `npm install` hangs | Check proxy env vars; use a mirror if needed (`npm config set registry https://registry.npmmirror.com`). |

## 9. Packaging / release

```powershell
git archive --format=zip -o dist/phone-transfer-v1.0.0.zip HEAD
```

`dist/` and `node_modules/` are gitignored. A release zip contains source only — users run `npm install` (or `.\setup.ps1`).
