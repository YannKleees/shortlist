import json
import re

from conftest import signed_in
from fastapi.testclient import TestClient

from shortlist import discover, people
from shortlist.__main__ import main
from shortlist.extract import rule_extract
from shortlist.scoring import score_job
from shortlist.server import create_app


def test_somebody_else_gets_a_sift_of_their_own(tmp_path, monkeypatch, capsys):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("SHORTLIST_PUBLIC_URL", "https://laptop.example.ts.net")
    path = tmp_path / "shortlist.db"
    mine = signed_in(create_app(path, env={}))
    mine.post("/api/jobs", json={"company": "Acme", "role": "Data Scientist"})
    assert main(["--db", str(path), "--new-person", "Jill"]) == 0
    said = capsys.readouterr().out
    assert "--https=8443 8001" in said
    token = re.search(r"https://laptop\.example\.ts\.net:8443/#/join/(\S+)", said)[1]
    who = people.load(path)[0]
    hers = TestClient(create_app(people.database(path, who), env={}, cookie="shortlist_session_jill"))
    assert hers.get("/api/auth/state").json() == {"needsSetup": False, "user": None}, "no stranger can claim it"
    assert hers.post("/api/auth/login", json={"name": "Jill", "password": ""}).status_code == 401
    assert hers.post("/api/auth/join", json={"token": token}).json()["user"]["role"] == "owner"
    assert hers.get("/api/jobs").json() == [] and "shortlist_session_jill" in hers.cookies and hers.get("/api/status").json()["home"] == ""
    assert hers.put("/api/me", json={"password": "a long password"}).status_code == 200
    assert main(["--db", str(path), "--new-person", "jill"]) == 0 and len(json.loads((tmp_path / "people.json").read_text())) == 1


def test_the_guided_setup_goes_on_where_you_left_and_ends(tmp_path):
    c = signed_in(create_app(tmp_path / "a.db", env={}))
    step = lambda: c.get("/api/status").json()["welcome"]
    assert step() == "password"
    c.put("/api/settings", json={"welcome": "places", "profile": {"roles": "Event Manager", "levels": ["mid"]}})
    assert step() == "places", "saving the job title does not end it"
    c.put("/api/settings", json={"welcome": "nonsense"})
    assert step() == "places"
    c.put("/api/settings", json={"welcome": "done"})
    assert step() == ""
    old = signed_in(create_app(tmp_path / "b.db", env={}))
    old.put("/api/settings", json={"profile": {"roles": "Data Scientist"}})
    assert old.get("/api/status").json()["welcome"] == "", "somebody who uses Sift already is not asked"


def test_a_job_in_the_second_place_is_not_far(tmp_path):
    points = {"junglinster": (49.71, 6.25), "luxembourg": (49.61, 6.13), "utrecht": (52.09, 5.12), "berlin": (52.52, 13.40)}

    class Reply:
        def __init__(self, hit):
            self.hit = hit

        def json(self):
            return [{"lat": self.hit[0], "lon": self.hit[1]}] if self.hit else []
    a = create_app(tmp_path / "a.db", env={}, wiki_get=None, geo_get=lambda url, params=None, **kw: Reply(points.get(params["q"].split(",")[0].lower())))
    c = signed_in(a)
    c.put("/api/settings", json={"home": "Junglinster", "profile": {"roles": "Data Scientist", "where": ["Luxembourg", "Utrecht"]}})

    def part(place):
        job = c.post("/api/jobs", json={"company": place, "role": "Data Scientist", "location": place}).json()
        return next(r for r in job["reasons"] if r["key"] == "distance")
    assert part("Utrecht")["points"] == 10 and "Utrecht" in part("Utrecht")["note"]
    assert part("Berlin")["points"] == 0
    assert [s["place"] for s in discover._spots("linkedin", "any", ["Luxembourg", "Utrecht"])] == ["Luxembourg", "Utrecht"]


def test_a_manager_title_you_ask_for_is_not_a_senior_job():
    level = lambda title, *roles: rule_extract("", title, roles)["seniority"]
    assert level("Marketing Manager") == "senior" and level("Marketing Manager", "Marketing Manager") != "senior"
    assert level("Senior Marketing Manager", "Marketing Manager") == "senior" and level("Head of Marketing", "Marketing Manager") == "senior"
    want = {"roles": ["Marketing Manager"], "levels": ["mid"], "years": 3, "where": ["Luxembourg"], "setup": "", "degrees": []}
    job = {"company": "X", "role": "Marketing Manager", "location": "Luxembourg", "posting_text": "Marketing Manager, hybrid. 3 years of experience. English."}
    assert score_job(job, "Marketing", profile=want)["score"] >= 60


def test_other_professions_are_not_filtered_as_no_data_job():
    assert discover.relevant("Marketing Manager", {"roles": ["Marketing Manager"]})
    assert not discover.relevant("Sales Manager", {"roles": ["Data Scientist"]})
