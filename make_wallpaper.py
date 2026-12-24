"""把当前桌面二维码贴到原壁纸右上角并设为桌面背景。

用法: python make_wallpaper.py [--no-set] [--wallpaper <path>] [--qr <path>]
默认取注册表当前壁纸 + 桌面「手机传文件-扫码上传.png」。
"""
import ctypes
import os
import sys
import winreg
from PIL import Image


def current_wallpaper():
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Control Panel\Desktop") as k:
        return winreg.QueryValueEx(k, "WallPaper")[0]


def set_wallpaper(path):
    SPI_SETWALLPAPER, SPIF_UPDATEINIFILE, SPIF_SENDCHANGE = 0x14, 0x1, 0x2
    ok = ctypes.windll.user32.SystemParametersInfoW(
        SPI_SETWALLPAPER, 0, path, SPIF_UPDATEINIFILE | SPIF_SENDCHANGE)
    if not ok:
        raise RuntimeError("SystemParametersInfo failed")


def main():
    args = sys.argv[1:]
    no_set = "--no-set" in args
    wall_src = current_wallpaper()
    qr_src = os.path.expandvars(r"%USERPROFILE%\Desktop\手机传文件-扫码上传.png")
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "wallpaper-qr.jpg")
    if "--wallpaper" in args:
        wall_src = args[args.index("--wallpaper") + 1]
    if "--qr" in args:
        qr_src = args[args.index("--qr") + 1]
    if not os.path.exists(wall_src):
        raise FileNotFoundError(f"wallpaper not found: {wall_src}")
    if not os.path.exists(qr_src):
        raise FileNotFoundError(f"QR not found: {qr_src} (start server.js first)")

    wall = Image.open(wall_src).convert("RGB")
    qr = Image.open(qr_src).convert("RGB")
    size = max(240, min(360, int(wall.width * 0.18)))
    qr = qr.resize((size, size), Image.NEAREST)
    margin = 24
    wall.paste(qr, (wall.width - size - margin, margin))
    wall.save(out, "JPEG", quality=92)
    print(f"saved {out}  {wall.size}  QR {size}x{size} at ({wall.width - size - margin},{margin}) top-right")
    if not no_set:
        set_wallpaper(out)
        print("wallpaper set")


if __name__ == "__main__":
    main()
