import json
import shutil
import subprocess

import pytest
from conftest import signed_in
from test_find import CV, POSTING, card

from shortlist import cloud, db
from shortlist.server import create_app

PUSH = [{"endpoint": "https://push.example/phone", "p256dh": "k", "auth": "a"}]


def site(*cards):
    return lambda url, *a: "".join(cards) if "seeMoreJobPostings" in url else f"<div class='show-more-less-html__markup'>{POSTING}</div>"


def go(folder, fetch, sent, **secret):
    return cloud.run(folder, {"cv": CV, "push": PUSH, **secret}, pause=0, fetch=fetch, post=lambda url, body: "{}", wiki_get=None, geo_get=None, env={},
                     push_send=lambda info, **k: sent.append(json.loads(k["data"])))


def test_the_search_on_github_finds_tells_and_does_not_repeat(tmp_path):
    ask = {"settings": {"profile": json.dumps({"roles": "Data Scientist", "levels": ["junior"], "where": "Luxembourg", "years": "2"})},
           "known": [{"id": "job-1", "title": "Data Scientist", "company": "Fabrikam"}]}
    (tmp_path / "search.json").write_text(json.dumps(ask))
    fetch, sent = site(card(1, "Data Scientist", "Northwind"), card(2, "Data Scientist", "Fabrikam")), []
    good = go(tmp_path, fetch, sent)
    assert [f["company"] for f in good] == ["Northwind"], "the laptop has the other one already"
    assert len(sent) == 1 and "Data Scientist at Northwind" in sent[0]["body"] and sent[0]["url"].startswith("https://"), "a tap opens the posting"
    text = (tmp_path / "found.json").read_text()
    assert json.loads(text)["items"][0]["told"] and "push.example" not in text and "Yann Example" not in text, "nothing private in the file"
    assert go(tmp_path, fetch, sent) == [] and len(sent) == 1
    assert len(json.loads((tmp_path / "found.json").read_text())["items"]) == 1


@pytest.mark.skipif(not shutil.which("git"), reason="needs git")
def test_the_laptop_takes_the_finds_in_and_says_what_it_knows(tmp_path, monkeypatch):
    git = lambda *a, cwd=tmp_path: subprocess.run(["git", "-c", "init.defaultBranch=main", *a], cwd=cwd, check=True, capture_output=True, text=True).stdout
    git("init", "--bare", "hub.git"), git("clone", "hub.git", "data")
    data = tmp_path / "data"
    git("config", "user.name", "T", cwd=data), git("config", "user.email", "t@example.com", cwd=data)
    item = {"id": "li-1", "title": "Data Scientist", "company": "Northwind", "location": "Luxembourg", "link": "https://lu.linkedin.com/jobs/view/1",
            "source": "LinkedIn", "posted": "", "found_at": db.now(), "text": POSTING, "told": True}
    (data / "found.json").write_text(json.dumps({"items": [item]}))
    git("add", ".", cwd=data), git("commit", "-m", "x", cwd=data), git("push", "-u", "origin", "HEAD", cwd=data)
    real, secrets = cloud._cmd, []
    monkeypatch.setattr(cloud, "_cmd", lambda args, folder, text=None: secrets.append(text) if args[0] == "gh" else real(args, folder, text))
    a = create_app(tmp_path / "a.db", env={}, geo_get=None, fetch=lambda url: "")
    c = signed_in(a)
    assert cloud.sync(a) is None, "not connected yet"
    c.put("/api/settings", json={"home": "Junglinster", "profile": {"roles": "Data Scientist", "levels": ["junior"], "where": "Luxembourg", "years": "2"}})
    db.set_setting(a.state.con, "cloud_folder", str(data))
    assert cloud.sync(a) == 1 and [f["id"] for f in c.get("/api/finds").json()["items"]] == ["li-1"]
    a.state.pusher.notify = lambda *x, **k: pytest.fail("the phone heard about it already")
    assert a.state.tell_finds() == 0
    shared = git("show", "main:search.json", cwd=tmp_path / "hub.git")
    assert '"li-1"' in shared and "Junglinster" not in shared and json.loads(secrets[0])["home"] == "Junglinster"
    commits = git("rev-list", "--count", "main", cwd=tmp_path / "hub.git")
    assert cloud.sync(a) == 0 and len(secrets) == 1 and git("rev-list", "--count", "main", cwd=tmp_path / "hub.git") == commits, "nothing new, nothing sent"
