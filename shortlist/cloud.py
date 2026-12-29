"""The job search on GitHub, for the hours when the laptop is off.

A private repository holds two files. `search.json` is written by the laptop: what you look for and which jobs it knows.
`found.json` is written by the search on GitHub: what it found. Each file has one writer, so they never conflict. Your
CV, your home and the keys for notifications are not in the files but in the repository's secret SIFT_SECRET.

    python -m shortlist --cloud FOLDER           connect the laptop to the clone of the private repository in FOLDER
    python -m shortlist.cloud FOLDER             what GitHub runs
"""

import hashlib
import json
import os
import subprocess
import sys
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path

from . import db

SHARED = ("profile", "languages", "hidden_companies", "github_projects")  # settings the search needs and that are not secret
KEEP_DAYS = 21
MAX_PUSH = 5
WORKFLOW = """name: Search for jobs

on:
  schedule:
    - cron: "17 6,11,17 * * *"  # in UTC: about 7:17, 12:17 and 18:17 in Luxembourg, an hour later in summer
  workflow_dispatch:

permissions:
  contents: write

concurrency: search

jobs:
  search:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - uses: actions/checkout@v4
        with:
          repository: YannKleees/shortlist
          ref: %s
          path: sift
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
          cache: pip
          cache-dependency-path: sift/pyproject.toml
      - run: pip install -q -e ./sift
      - run: python -m shortlist.cloud .
        env:
          SIFT_SECRET: ${{ secrets.SIFT_SECRET }}
          TZ: Europe/Luxembourg
      - run: |
          git config user.name "Sift search"
          git config user.email "sift-search@users.noreply.github.com"
          git add found.json
          git diff --cached --quiet && exit 0
          git commit -qm "Job search"
          git pull -q --rebase
          git push -q
"""


def _read(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _write(path, data):
    text = json.dumps(data, ensure_ascii=False, indent=1, sort_keys=True) + "\n"
    if Path(path).exists() and Path(path).read_text(encoding="utf-8") == text:
        return False
    Path(path).write_text(text, encoding="utf-8", newline="\n")
    return True


# On GitHub

def run(folder, secret=None, pause=1.0, **app_args):
    """Search once with an empty database that knows what the laptop knows. Returns the finds that fit."""
    from .discover import Finds
    from .server import create_app
    folder, secret = Path(folder), secret or {}
    ask, before = _read(folder / "search.json"), _read(folder / "found.json")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        path = Path(tmp) / "search.db"
        con = db.connect(path)
        for k, v in {**ask.get("settings", {}), "home": secret.get("home", ""), "vapid_private": secret.get("vapid", ""),
                     "finds_deep": before.get("deep", "")}.items():
            if v:
                db.set_setting(con, k, v)
        if secret.get("cv"):
            con.execute("INSERT INTO cv (filename, text, uploaded_at) VALUES ('cv', ?, ?)", (secret["cv"], db.now()))
        owner = db.add_user(con, "owner", "owner")
        for s in secret.get("push", []):
            db.save_push(con, owner, s["endpoint"], s["p256dh"], s["auth"])
        finds, items = Finds(con), before.get("items", [])
        for f in [*ask.get("known", []), *items]:
            finds.add({"id": f["id"], "title": f["title"], "company": f["company"], "state": "skipped"})
        app = create_app(path, **app_args)
        if app.state.find(every_hours=0, read=12, pause=pause) is None:
            print("Nothing to search for: enter a job title in Sift under Settings, What you are looking for.")
            return []
        app.state.read_some(pause=pause)
        new = finds.new()  # everything known came in as skipped, so these are from this run
        good = [f for f in new if f["read"] and f["fit"] in ("Top pick", "Good")]
        told = _tell(app.state.pusher, good)
        for name, r in json.loads(db.get_setting(con, "finds_sources") or "{}").items():
            print(f"{name}: {r['found'] if r['ok'] else 'no answer'}")
        if not secret.get("push"):
            print("No phone is registered: turn on Notifications in Sift on your phone")
        for why in dict.fromkeys(app.state.pusher.failed):
            print(f"Notification not sent: {why.replace(chr(10), ' ')}")
        print(f"{len(new)} new, {len(good)} fit, {len(told)} sent to your phone")
        since = (datetime.now(UTC) - timedelta(days=KEEP_DAYS)).isoformat()
        items = [f for f in items if f["found_at"] > since] + [
            {**{k: f[k] or "" for k in ("id", "title", "company", "location", "link", "source", "posted", "found_at")},
             "text": "" if f["fit"] == "Stretch" else (f["text"] or "")[:12000], "told": f["id"] in told} for f in new]
        _write(folder / "found.json", {"deep": db.get_setting(con, "finds_deep") or "", "items": items})
        con.raw.close()
        app.state.con.raw.close()
        return good


def _tell(pusher, good):
    """One notification per job, each opening the posting itself: Sift may be offline when you tap it."""
    told = set()
    for f in good[:MAX_PUSH]:
        n = len(pusher.sent)
        where = f"{' at ' + f['company'] if f['company'] else ''}{', ' + f['location'] if f['location'] else ''}"
        pusher.notify(f"New job that fits: {f['score']} of 100", f"{f['title']}{where}", url=f["link"], role="owner", tag=f"find-{f['id']}", wait=True)
        if len(pusher.sent) > n:
            told.add(f["id"])
    if told and len(good) > MAX_PUSH:
        pusher.notify(f"{len(good) - MAX_PUSH} more new jobs that fit", "They are in Sift when your laptop is on.", url="/#/find",
                      role="owner", tag="find-more", wait=True)
        told |= {f["id"] for f in good}
    return told


# On the laptop

def _cmd(args, folder, text=None):
    # No window flashes up and nothing waits for a password: without a login it fails and the next round tries again.
    return subprocess.run(args, cwd=folder, input=text, capture_output=True, text=True, encoding="utf-8", timeout=120, check=True,
                          env={**os.environ, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"},
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout.strip()


def _secret(con):
    owner = [t for t in db.push_targets(con, role="owner")
             if "find" not in json.loads(db.get_setting(con, f"push_off_{t['user_id']}") or "[]")]
    return {"home": db.get_setting(con, "home") or "", "cv": (db.get_cv(con) or {}).get("text", ""), "vapid": db.get_setting(con, "vapid_private") or "",
            "push": [{k: t[k] for k in ("endpoint", "p256dh", "auth")} for t in owner]}


def _known(con):
    jobs = [{"id": f"job-{j['id']}", "title": j["role"] or "", "company": j["company"] or ""} for j in db.list_jobs(con)]
    return jobs + [dict(r) for r in con.execute("SELECT id, title, company FROM finds ORDER BY id").fetchall()]


def sync(app):
    """Take in what GitHub found, and tell it what the laptop knows. Returns how many jobs came in, or None when not connected."""
    con = app.state.con
    folder = db.get_setting(con, "cloud_folder")
    if not folder:
        return None
    _cmd(["git", "pull", "-q", "--rebase", "--autostash"], folder)
    added = app.state.import_found(_read(Path(folder) / "found.json").get("items", []))
    _write(Path(folder) / "search.json", {"settings": {k: db.get_setting(con, k) or "" for k in SHARED}, "known": _known(con)})
    if _cmd(["git", "status", "--porcelain", "search.json"], folder):
        _cmd(["git", "add", "search.json"], folder)
        _cmd(["git", "commit", "-qm", "What Sift is looking for"], folder)
    if _cmd(["git", "log", "@{u}..", "--oneline"], folder):
        _cmd(["git", "push", "-q"], folder)
    secret = json.dumps(_secret(con), ensure_ascii=False)
    digest = hashlib.sha256(secret.encode()).hexdigest()
    if db.get_setting(con, "cloud_secret") != digest:
        _cmd(["gh", "secret", "set", "SIFT_SECRET"], folder, secret)
        db.set_setting(con, "cloud_secret", digest)
    return added


def connect(path, folder):
    """Set the private repository up and connect this laptop to it. Refuses a public one."""
    from .server import create_app
    folder = str(Path(folder).resolve())
    repo = json.loads(_cmd(["gh", "repo", "view", "--json", "isPrivate,nameWithOwner"], folder))
    if not repo["isPrivate"]:
        print(f"{repo['nameWithOwner']} is public. Make it private first: it would show what you apply for.")
        return 1
    ref = _cmd(["git", "branch", "--show-current"], Path(__file__).resolve().parent) or "main"
    flow = Path(folder) / ".github" / "workflows" / "search.yml"
    flow.parent.mkdir(parents=True, exist_ok=True)
    flow.write_text(WORKFLOW.replace("%s", ref), encoding="utf-8", newline="\n")
    _cmd(["git", "add", ".github"], folder)
    if _cmd(["git", "status", "--porcelain", ".github"], folder):
        _cmd(["git", "commit", "-qm", "Search for jobs three times a day"], folder)
    _cmd(["git", "push", "-q", "-u", "origin", "HEAD"], folder)
    app = create_app(path)
    db.set_setting(app.state.con, "cloud_folder", folder)
    db.set_setting(app.state.con, "cloud_secret", "")
    sync(app)
    phones = len(_secret(app.state.con)["push"])
    print(f"Connected to {repo['nameWithOwner']}. Devices with notifications: {phones}")
    return 0


if __name__ == "__main__":
    run(sys.argv[1] if len(sys.argv) > 1 else ".", json.loads(os.environ.get("SIFT_SECRET") or "{}"))
