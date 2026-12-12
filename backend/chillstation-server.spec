# PyInstaller build of the ChillStation server for the Windows app.
#   cd backend && pyinstaller --noconfirm chillstation-server.spec
# Produces dist/chillstation-server/ (one folder: faster start than one-file, no temp unpacking).
import sys
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

ROOT = Path(SPECPATH).resolve().parent  # noqa: F821  (SPECPATH is set by PyInstaller)
WEB = ROOT / "apps" / "web" / "dist"
if not (WEB / "index.html").exists():
    raise SystemExit("Build the web app first: npm run build -w @chillstation/web")

hidden = (
    collect_submodules("chillstation")
    + collect_submodules("uvicorn")
    + collect_submodules("yt_dlp")
    + collect_submodules("yt_dlp_ejs")
    + ["sqlalchemy.dialects.sqlite", "alembic.runtime.migration", "alembic.ddl.sqlite", "watchfiles", "multipart", "python_multipart"]
)
datas = [
    (str(WEB), "web"),
    ("chillstation/migrations", "chillstation/migrations"),
    *collect_data_files("yt_dlp_ejs"),
    *collect_data_files("certifi"),
]
# Optional: a release build can drop ffmpeg(.exe) in backend/vendor/ffmpeg/ for format conversion.
if (Path("vendor") / "ffmpeg").is_dir():
    datas.append(("vendor/ffmpeg", "ffmpeg"))

a = Analysis(  # noqa: F821
    ["server_entry.py"],
    pathex=["."],
    hiddenimports=hidden,
    datas=datas,
    # Things a developer machine may have installed that the server never imports.
    excludes=["tkinter", "pytest", "IPython", "matplotlib", "numpy", "django", "PIL", "pytz", "asyncpg", "yaml",
              "psycopg2", "pandas", "setuptools"],
    noarchive=False,
)
pyz = PYZ(a.pure)  # noqa: F821
# The .ico is for Windows. macOS and Linux take their icon from the app bundle.
icon = str(ROOT / "apps" / "desktop" / "assets" / "icon.ico") if sys.platform == "win32" else None
exe = EXE(  # noqa: F821
    # console=True: uvicorn logs to stdout; the app starts it with windowsHide so no window shows.
    pyz, a.scripts, [], exclude_binaries=True, name="chillstation-server",
    console=True, icon=icon,
)
coll = COLLECT(exe, a.binaries, a.datas, name="chillstation-server")  # noqa: F821
