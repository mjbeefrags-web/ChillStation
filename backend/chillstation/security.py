"""Who may use this server.

- The computer running it is trusted, but only when the TCP peer *and* the Host
  header are loopback. Checking Host blocks DNS-rebinding attacks, where a
  website resolves its own name to 127.0.0.1.
- Requests a browser marks as cross-site (Sec-Fetch-Site) are refused, so other
  websites can't drive your library through your browser.
- Other devices pair once (QR code or password) and then carry an HttpOnly cookie.
"""
from __future__ import annotations

import hashlib
import secrets
import socket
import threading
import time
from dataclasses import dataclass

from fastapi import HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import utcnow
from .models import Device

COOKIE = "chill_device"
COOKIE_MAX_AGE = 60 * 60 * 24 * 400
LOOPBACK_PEERS = {"127.0.0.1", "::1"}
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "[::1]"}


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def host_name(request: Request) -> str:
    host = request.headers.get("host", "")
    if host.startswith("["):
        return host.split("]")[0] + "]"
    return host.rsplit(":", 1)[0] if ":" in host else host


def is_loopback(request: Request) -> bool:
    peer = request.client.host if request.client else ""
    return peer in LOOPBACK_PEERS and host_name(request).lower() in LOOPBACK_HOSTS


def is_cross_site(request: Request) -> bool:
    return request.headers.get("sec-fetch-site") == "cross-site"


def lan_addresses() -> list[str]:
    """This computer's address(es) on the local network, best guess first."""
    found: list[str] = []
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))  # no packet is sent; it just picks a route
            found.append(s.getsockname()[0])
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip not in found and not ip.startswith("127."):
                found.append(ip)
    except OSError:
        pass
    return found


@dataclass
class Pairing:
    code: str
    expires: float
    name: str


class PairingCodes:
    """Short-lived, single-use codes shown as a QR code on a trusted device."""

    def __init__(self) -> None:
        self._codes: dict[str, Pairing] = {}
        self._lock = threading.Lock()

    def create(self, ttl: int = 300, name: str = "") -> Pairing:
        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        code = "".join(secrets.choice(alphabet) for _ in range(8))
        pairing = Pairing(code=code, expires=time.time() + ttl, name=name)
        with self._lock:
            self._codes = {c: p for c, p in self._codes.items() if p.expires > time.time()}
            self._codes[code] = pairing
        return pairing

    def redeem(self, code: str) -> Pairing | None:
        code = (code or "").strip().upper().replace("-", "")
        with self._lock:
            pairing = self._codes.pop(code, None)
        if pairing and pairing.expires > time.time():
            return pairing
        return None


def new_device(session: Session, name: str) -> str:
    token = secrets.token_urlsafe(32)
    session.add(Device(name=name[:120] or "Device", token_hash=hash_token(token)))
    session.commit()
    return token


def device_name(user_agent: str) -> str:
    ua = user_agent or ""
    for needle, label in (("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android phone"),
                          ("Windows", "Windows PC"), ("Macintosh", "Mac"), ("Linux", "Linux computer")):
        if needle in ua:
            return label
    return "Device"


def current_device(request: Request, session: Session) -> Device | None:
    token = request.cookies.get(COOKIE)
    auth = request.headers.get("authorization", "")
    if not token and auth.lower().startswith("bearer "):
        token = auth[7:].strip()
    if not token:
        return None
    device = session.scalar(select(Device).where(Device.token_hash == hash_token(token)))
    if device and (device.last_seen is None or (utcnow() - device.last_seen).total_seconds() > 300):
        device.last_seen = utcnow()
        session.commit()
    return device


def check_access(request: Request, session: Session, auth_mode: str, trust_local: bool = True) -> str:
    """Returns how the caller is trusted ("local", "device", "open") or raises 401/403."""
    if auth_mode == "none":
        return "open"
    if is_cross_site(request):
        raise HTTPException(403, "Requests from other websites aren't allowed.")
    if trust_local and is_loopback(request):
        return "local"
    if current_device(request, session):
        return "device"
    raise HTTPException(401, "This device isn't paired with your ChillStation yet.")
