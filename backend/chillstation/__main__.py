"""Command line: `python -m chillstation serve` (and a few maintenance commands)."""
from __future__ import annotations

import argparse
import json
import logging
import os
import sys
import webbrowser
from pathlib import Path


def _settings(args):
    from .config import Settings

    overrides = {}
    for name in ("host", "port", "data_dir", "media_dir"):
        value = getattr(args, name, None)
        if value is not None:
            overrides[name] = value
    if getattr(args, "no_starter", False):
        overrides["starter"] = False
    return Settings(**overrides)


def _exit_with_parent(pid: int) -> None:
    """Stop when the app that started us is gone, even if it crashed without stopping us.

    SQLite in WAL mode survives an abrupt exit, and unfinished download jobs are retried on the next start.
    """
    import threading

    def wait() -> None:
        if os.name == "nt":
            import ctypes

            kernel32 = ctypes.windll.kernel32
            handle = kernel32.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
            if not handle:
                return
            kernel32.WaitForSingleObject(handle, 0xFFFFFFFF)  # INFINITE
        else:
            import time

            while os.getppid() == pid:
                time.sleep(2)
        logging.getLogger("chillstation").info("The app that started the server has closed; stopping.")
        os._exit(0)

    threading.Thread(target=wait, name="parent-watch", daemon=True).start()


def serve(args) -> None:
    import uvicorn

    from .app import create_app

    settings = _settings(args)
    if os.environ.get("CHILL_PARENT_PID", "").isdigit():
        _exit_with_parent(int(os.environ["CHILL_PARENT_PID"]))
    if args.lan and settings.host in ("127.0.0.1", "localhost"):
        settings.host = "0.0.0.0"
    app = create_app(settings)
    url = f"http://127.0.0.1:{settings.port}/app/"
    print(f"ChillStation {__import__('chillstation').__version__} on {url}  (data: {settings.data_dir})",
          flush=True)
    if args.open:
        webbrowser.open(url)
    uvicorn.run(app, host=settings.host, port=settings.port, log_level=args.log_level,
                proxy_headers=True, forwarded_allow_ips=os.environ.get("CHILL_FORWARDED_IPS", "127.0.0.1"),
                timeout_graceful_shutdown=3)


def import_legacy(args) -> None:
    from .context import Context
    from .db import migrate
    from .services.legacy import import_django

    settings = _settings(args)
    ctx = Context(settings)
    migrate(ctx.engine)
    with ctx.Session() as session:
        stats = import_django(session, Path(args.db), Path(args.media))
    print(f"Imported {stats['tracks']} songs in {stats['albums']} albums and {stats['playlists']} playlists "
          f"({stats['missing']} songs skipped because their file is missing).")


def openapi(args) -> None:
    from .app import create_app
    from .config import Settings

    app = create_app(Settings(starter=False), start=False)
    text = json.dumps(app.openapi(), indent=2)
    if args.out:
        Path(args.out).write_text(text, encoding="utf-8")
    else:
        sys.stdout.write(text)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="chillstation", description="ChillStation music server")
    sub = parser.add_subparsers(dest="command")

    p = sub.add_parser("serve", help="Run the server (default)")
    p.add_argument("--host")
    p.add_argument("--port", type=int)
    p.add_argument("--data-dir", type=Path)
    p.add_argument("--media-dir", type=Path)
    p.add_argument("--lan", action="store_true", help="Listen on your network so phones can connect")
    p.add_argument("--open", action="store_true", help="Open the app in your browser")
    p.add_argument("--no-starter", action="store_true", help="Don't download the starter albums")
    p.add_argument("--log-level", default="info")
    p.set_defaults(func=serve)

    p = sub.add_parser("import-legacy", help="Import a library from the old Django version")
    p.add_argument("--db", required=True, help="Path to the old db.sqlite3")
    p.add_argument("--media", required=True, help="Path to the old media folder")
    p.add_argument("--data-dir", type=Path)
    p.set_defaults(func=import_legacy)

    p = sub.add_parser("openapi", help="Print the OpenAPI schema (used to generate client types)")
    p.add_argument("--out")
    p.set_defaults(func=openapi)

    args = parser.parse_args(argv)
    if not args.command:
        args = parser.parse_args(["serve", *(argv or sys.argv[1:])])
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    args.func(args)


if __name__ == "__main__":
    main()
