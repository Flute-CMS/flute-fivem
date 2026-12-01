"""
Mock Flute site for the GameLink v1 subset FluteFiveMConnect uses
(app/Core/Api/GameLink/PROTOCOL.md in the Flute CMS repository).

Endpoints under /api/v1/link: sync, commands/ack, events, accounts/link, accounts/login-url, menu, menu/action.
One mode only: X-Flute-Key, timestamp, nonce and a signature over all of them; a bearer is refused. Every answer
to the key is signed. The first sync is answered 503 with X-Flute-Restarting to exercise the retry. The second sync offers
command 1 again with a new claim token, which must come back done without running twice.
State: GET /test/state, GET /test/health.
"""

import hashlib
import hmac
import json
import sys
import time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from threading import Lock
from urllib.parse import urlsplit, parse_qs

TOKEN = "flute_srv_" + "0123456789abcdef" * 3
KEY = hashlib.sha256(TOKEN.encode()).hexdigest().encode()
KEY_ID = hashlib.sha256(KEY).hexdigest()[:32]
BASE = "/api/v1/link"
ROCKSTAR = "b" * 40


def command(cid, claim, kind="action", action=None, cmd=None, args=None, player=None, require_online=False, expires_at=None):
    return {"id": cid, "claim_token": claim, "kind": kind, "command": cmd, "action": action, "args": args or {},
            "player": player, "require_online": require_online, "delay": 0, "expires_at": expires_at, "attempt": 1}


PLAYER = {"identity": {"type": "rockstar", "value": ROCKSTAR}, "name": "Tester"}
FIRST_BATCH = [
    command(1, "c1", kind="raw", cmd="say FluteFiveMConnect sync test passed"),
    command(2, "c2", action="message.broadcast", args={"text": "Command queue works"}),
    command(3, "c3", action="teleport.somewhere"),
    command(4, "c4", kind="raw", cmd="say too late", expires_at="2000-01-01T00:00:00+00:00"),
    command(5, "c5", action="notify.player", args={"title": "VIP", "text": "Thanks"}, player=PLAYER, require_online=True),
    command(6, "c6", action="group.add", args={"group": "vip"}, player=PLAYER),
    command(7, "c7", kind="raw", cmd="say hi; quit"),
]
SECOND_BATCH = [command(1, "c1b", kind="raw", cmd="say FluteFiveMConnect sync test passed")]

state_lock = Lock()
state = {
    "sync_count": 0, "restart_answers": 0, "last_sync_body": None, "acks": [], "events": [], "link_requests": [],
    "menu_requests": [], "menu_actions": [], "signed_requests": 0, "bad_signatures": 0, "signed_answers": 0,
    "bearer_requests": 0, "keyless_requests": 0,
}

MENU = {"id": "root", "type": "page", "label": "Menu", "label_short": "Menu", "items": [
    {"id": "core.profile", "type": "page", "label": "Profile", "label_short": "Profile", "icon": "user", "items": [
        {"id": "core.profile.login", "type": "button", "label": "Sign in", "label_short": "Sign in",
         "icon": "key", "disabled": False, "action": {"type": "link_action"}}]},
]}


def envelope(data):
    return {"data": data, "meta": {}, "errors": []}


def error(code, message):
    return {"data": None, "meta": {}, "errors": [{"code": code, "message": message}]}


def sign(message):
    return "sha256=" + hmac.new(KEY, message.encode(), hashlib.sha256).hexdigest()


def signature_ok(method, target, headers, body_bytes):
    ts, sig, nonce = headers.get("X-Flute-Timestamp"), headers.get("X-Flute-Signature"), headers.get("X-Flute-Nonce")
    if not ts or not sig or not nonce or abs(int(time.time() * 1000) - int(ts)) > 60_000:
        return False
    return hmac.compare_digest(sign(f"{ts}\n{method}\n{target}\n{hashlib.sha256(body_bytes).hexdigest()}\n{nonce}"), sig)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print(f"[mock-cms] {fmt % args}", flush=True)

    def do_GET(self):
        if self.path == "/test/state":
            with state_lock:
                return self.reply(200, state, sign_it=False)
        if self.path == "/test/health":
            return self.reply(200, {"status": "ok"}, sign_it=False)
        self.route("GET", b"")

    def do_POST(self):
        self.route("POST", self.rfile.read(int(self.headers.get("Content-Length", 0))))

    def route(self, method, body_bytes):
        if self.headers.get("Authorization") is not None:
            with state_lock:
                state["bearer_requests"] += 1
            return self.reply(401, error("unauthorized", "Bearer tokens are not accepted."), sign_it=False)
        if self.headers.get("X-Flute-Key") != KEY_ID:
            return self.reply(401, error("unauthorized", "Unknown key."), sign_it=False)
        with state_lock:
            state["keyless_requests"] += 1
        if not signature_ok(method, self.path, self.headers, body_bytes):
            with state_lock:
                state["bad_signatures"] += 1
            return self.reply(401, error("invalid_signature", "Bad signature."))
        with state_lock:
            state["signed_requests"] += 1

        body = json.loads(body_bytes) if body_bytes else {}
        url = urlsplit(self.path)
        path = url.path[len(BASE):] if url.path.startswith(BASE) else None

        if method == "POST" and path == "/sync":
            return self.sync(body)
        if method == "POST" and path == "/commands/ack":
            with state_lock:
                state["acks"].extend(body.get("acks", []))
            return self.reply(200, envelope({"results": [{"id": a.get("id"), "status": a.get("status")} for a in body.get("acks", [])]}))
        if method == "POST" and path == "/events":
            with state_lock:
                state["events"].extend(body.get("events", []))
            return self.reply(200, envelope({"accepted": len(body.get("events", [])), "duplicates": 0, "rejected": []}))
        if method == "POST" and path == "/accounts/link":
            with state_lock:
                state["link_requests"].append(body)
            if body.get("code", "").upper() == "VALID123":
                return self.reply(200, envelope({"user_id": 5, "name": "tester", "linked": False, "pending": True,
                                                 "message": "Almost done! Confirm the link on the website.",
                                                 "expires_at": "2030-01-01T00:10:00+00:00", "profile_url": None}))
            return self.reply(422, error("link_code_invalid", "Code unknown or expired."))
        if method == "POST" and path == "/accounts/login-url":
            return self.reply(200, envelope({"url": "http://mock/link/login/abc", "expires_at": "2030-01-01T00:00:00+00:00"}))
        if method == "GET" and path == "/menu":
            with state_lock:
                state["menu_requests"].append({"target": self.path, "query": parse_qs(url.query)})
            return self.reply(200, envelope({"enabled": True, "version": "v1", "root": MENU}))
        if method == "POST" and path == "/menu/action":
            with state_lock:
                state["menu_actions"].append(body)
            return self.reply(200, envelope({"result": "ok", "message": "Done", "refresh": False,
                                             "open_url": {"url": "http://mock/link/login/abc", "mode": "qr"}}))
        self.reply(404, error("not_found", "No such endpoint."))

    def sync(self, body):
        with state_lock:
            if state["restart_answers"] == 0:
                state["restart_answers"] += 1
                return self.restarting()
            state["sync_count"] += 1
            state["last_sync_body"] = body
            state["acks"].extend(body.get("acks", []))
            state["events"].extend(body.get("events", []))
            n = state["sync_count"]
            cmds = FIRST_BATCH if n == 1 else SECOND_BATCH if n == 2 else []
            accepted = len(body.get("events", []))
        self.reply(200, envelope({
            "server_id": 1, "server_time": time.strftime("%Y-%m-%dT%H:%M:%S+00:00", time.gmtime()),
            "next_sync": 2, "maintenance": False, "events": {"accepted": accepted, "duplicates": 0, "rejected": []},
            "commands": cmds, "data": {}, "menu_enabled": True, "menu_version": "v1",
        }))

    def restarting(self):
        payload = b"Restarting"
        self.send_response(503)
        self.send_header("X-Flute-Restarting", "1")
        self.send_header("Retry-After", "1")
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def reply(self, code, data, sign_it=True):
        nonce = self.headers.get("X-Flute-Nonce")
        if sign_it and nonce:
            signed = json.dumps(data)
            digest = hashlib.sha256(signed.encode()).hexdigest()
            data = {"signed": signed, "signature": sign(f"response\n{nonce}\n{code}\n{digest}")}
            with state_lock:
                state["signed_answers"] += 1
        payload = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8888
    host = sys.argv[2] if len(sys.argv) > 2 else "127.0.0.1"
    print(f"[mock-cms] listening on {host}:{port}", flush=True)
    ThreadingHTTPServer((host, port), Handler).serve_forever()
