"""
Asserts what the plugin did against the mock site (GET /test/state).
usage: verify.py <mock-url> <timeout-seconds> [--with-player]
"""

import json
import sys
import time
import urllib.request

MOCK_URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8888"
TIMEOUT = int(sys.argv[2]) if len(sys.argv) > 2 else 120
WITH_PLAYER = "--with-player" in sys.argv
ROCKSTAR = "b" * 40


def get_state():
    with urllib.request.urlopen(f"{MOCK_URL}/test/state", timeout=5) as resp:
        return json.loads(resp.read())


def acks_by_id(st):
    out = {}
    for a in st["acks"]:
        out.setdefault(a["id"], []).append(a)
    return out


def last(acks, cid):
    return (acks.get(cid) or [{}])[-1]


def main():
    deadline = time.time() + TIMEOUT
    st = None
    while time.time() < deadline:
        try:
            st = get_state()
            acks = acks_by_id(st)
            if last(acks, 1).get("claim_token") == "c1b" and len(acks) >= 7 and st["sync_count"] >= 3:
                break
        except Exception:
            pass
        time.sleep(2)
    if st is None:
        print("FAIL: could not reach the mock site", flush=True)
        sys.exit(1)

    body = st.get("last_sync_body") or {}
    platform = body.get("platform") or {}
    caps = platform.get("capabilities") or {}
    menu = caps.get("menu") or {}
    acks = acks_by_id(st)
    checks = [
        ("a 503 restart answer was retried", st["restart_answers"] == 1 and st["sync_count"] >= 1, st["restart_answers"]),
        ("platform.game = fivem", platform.get("game") == "fivem", platform.get("game")),
        ("platform.plugin names the plugin", str(platform.get("plugin", "")).startswith("FluteFiveMConnect/"), platform.get("plugin")),
        ("platform.auth_mode = online", platform.get("auth_mode") == "online", platform.get("auth_mode")),
        ("capabilities.actions has raw and the typed actions", all(a in caps.get("actions", []) for a in ["raw", "player.kick", "message.player", "notify.player", "group.add", "ban.apply"]), caps.get("actions")),
        ("capabilities.link", caps.get("link") is True, caps.get("link")),
        ("capabilities.menu is the NUI renderer", menu.get("html") is True and menu.get("qr") is True and menu.get("images") is True, menu),
        ("full player list", body.get("full") is True and isinstance(body.get("players"), list), body.get("full")),
        ("requests are signed, none refused", st["signed_requests"] > 0 and st["bad_signatures"] == 0, (st["signed_requests"], st["bad_signatures"])),
        ("answers were signed", st["signed_answers"] > 0, st["signed_answers"]),
        ("the token never went over the wire", st["bearer_requests"] == 0 and st["keyless_requests"] > 0, (st["bearer_requests"], st["keyless_requests"])),
        ("raw command acked done", last(acks, 1).get("status") == "done", acks.get(1)),
        ("re-delivered command acked done with the new claim token", any(a.get("claim_token") == "c1b" and a.get("status") == "done" for a in acks.get(1, [])), acks.get(1)),
        ("action acked done", last(acks, 2).get("status") == "done", acks.get(2)),
        ("unknown action acked failed: unsupported_action", last(acks, 3).get("status") == "failed" and last(acks, 3).get("reason") == "unsupported_action", acks.get(3)),
        ("expired command acked failed: expired", last(acks, 4).get("reason") == "expired", acks.get(4)),
        ("group.add for an offline-capable principal acked done", last(acks, 6).get("status") == "done", acks.get(6)),
        ("blacklisted raw acked failed: invalid_args", last(acks, 7).get("reason") == "invalid_args", acks.get(7)),
    ]
    if WITH_PLAYER:
        players = body.get("players") or []
        player = players[0] if players else {}
        events = st.get("events") or []
        checks += [
            ("player reported as rockstar", player.get("identity") == {"type": "rockstar", "value": ROCKSTAR}, player.get("identity")),
            ("player extra under the plugin key", "license" in ((player.get("extra") or {}).get("flutefivem") or {}), player.get("extra")),
            ("online-only notify acked done", last(acks, 5).get("status") == "done", acks.get(5)),
            ("player.join event with an id", any(e.get("type") == "player.join" and e.get("id") for e in events), [e.get("type") for e in events]),
            ("link claim sent", any(r.get("code") == "VALID123" and r.get("identity", {}).get("type") == "rockstar" for r in st["link_requests"]), st["link_requests"]),
            ("menu fetched with the signed query", any("rockstar%3A" in m["target"] for m in st["menu_requests"]), st["menu_requests"]),
            ("menu click carries a request_id", any((a.get("payload") or {}).get("request_id") for a in st["menu_actions"]), st["menu_actions"]),
        ]
    ok = True
    for name, passed, detail in checks:
        print(f"[{'PASS' if passed else 'FAIL'}] {name} :: {detail}", flush=True)
        ok = ok and passed
    if not ok:
        print(json.dumps(st, indent=2, default=str), flush=True)
        sys.exit(1)
    print("All checks passed!", flush=True)


if __name__ == "__main__":
    main()
