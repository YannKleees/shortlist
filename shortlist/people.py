"""Sift for somebody else on the same computer: an account of their own for their own job search.

    python -m shortlist --new-person Jill

Each person gets a separate database, port and address, so nobody sees the jobs, CV or mails of the other. One start of
Sift runs all of them. Who they are is in `people.json` next to the database.
"""

import json
import os
import re
import threading
import time
from pathlib import Path
from urllib.parse import urlparse

from . import db

DAYS = db.INVITE_DAYS
PORTS = (8443, 10000)  # besides 443, the ports Tailscale Funnel can open


def _file(path):
    return Path(path).resolve().parent / "people.json"


def load(path):
    try:
        return json.loads(_file(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def database(path, person):
    return str(Path(path).resolve().parent / person["db"])


def add(path, name, port=8000):
    """Make the account and print what to do. For a name that exists it only prints a new sign in link."""
    name, people = name.strip(), load(path)
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    if not slug:
        print("Give a name, for example: --new-person Jill")
        return 1
    who = next((p for p in people if p["slug"] == slug), None)
    if not who:
        if len(people) >= len(PORTS):
            print("Two more people is the most: Tailscale Funnel has no more ports.")
            return 1
        out = next(p for p in PORTS if p not in [x["out"] for x in people])
        base = os.environ.get("SHORTLIST_PUBLIC_URL", "").rstrip("/")
        who = {"name": name, "slug": slug, "db": f"shortlist-{slug}.db", "port": max([port, *[x["port"] for x in people]]) + 1, "out": out,
               "url": f"https://{urlparse(base).hostname}:{out}" if base else ""}
        con = db.connect(database(path, who))
        if not db.count_users(con):  # the owner exists from the start, so no stranger can claim the new address
            db.add_user(con, name, "owner")
            db.set_setting(con, "first_name", name.split()[0])
            db.set_setting(con, "looking_for", "The jobs named under What you are looking for.")
        con.raw.close()
        _file(path).write_text(json.dumps([*people, who], indent=1, ensure_ascii=False), encoding="utf-8")
    con = db.connect(database(path, who))
    owner = next(u for u in db.list_users(con) if u["role"] == "owner")
    link = f"{who['url'] or 'http://127.0.0.1:' + str(who['port'])}/#/join/{db.new_invite(con, owner['name'], 'owner', user_id=owner['id'])}"
    con.raw.close()
    print(f"{who['name']} has a Sift of their own, in {who['db']}.")
    print(f"1. Open its address once: tailscale funnel --bg --https={who['out']} {who['port']}")
    print("2. Restart Sift.")
    print(f"   {who['name']} chooses a password and is led through the setup after opening the link.")
    print(f"3. Send {who['name']} this link. It works once, for {DAYS} days: {link}")
    return 0


def start(path, watch, minutes, find, host="127.0.0.1"):
    """Run the Sift of every other person beside the main one."""
    import uvicorn

    from .server import create_app
    for n, p in enumerate(load(path), 1):
        try:
            where = database(path, p)
            db.backup(where, os.environ.get("SHORTLIST_BACKUPS"))
            # Your Claude key stays yours. The cookie has its own name, because cookies do not tell ports apart.
            env = {**{k: v for k, v in os.environ.items() if k != "ANTHROPIC_API_KEY"}, "SHORTLIST_PUBLIC_URL": p["url"]}
            app = create_app(where, env=env, cookie=f"shortlist_session_{p['slug'].replace('-', '_')}")
            server = uvicorn.Server(uvicorn.Config(app, host=host, port=p["port"], log_level="warning", proxy_headers=True, forwarded_allow_ips="*"))
            threading.Thread(target=server.run, daemon=True).start()
            threading.Thread(target=_later, args=(n * 240, watch, app, minutes, find), daemon=True).start()
            print(f"{p['name']}: http://{host}:{p['port']}")
        except Exception as e:  # one person's trouble must not stop the others
            print(f"The Sift of {p['name']} did not start: {e}")


def _later(seconds, watch, *args):
    time.sleep(seconds)  # not everybody asks the job sites in the same minute
    watch(*args)
