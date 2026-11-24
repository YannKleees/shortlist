import json

import pytest
import requests
from conftest import signed_in

from shortlist import boards, discover, ingest, insights
from shortlist.server import clean_profile, create_app

PROFILE = {"roles": ["Data Scientist", "Data Analyst"], "where": ["Luxembourg"], "levels": ["junior"]}
BI = ("We build dashboards in Power BI and Excel for the finance team. You write SQL against the warehouse, prepare monthly reports, "
      "check data quality and explain the numbers to controllers. Tableau is a plus. ")
ML = ("You train machine learning models in Python with PyTorch and scikit-learn, write NLP pipelines on large language models, "
      "ship them with Docker and track experiments. Deep learning research experience helps. ")


def posting(kind, i):
    return f"{kind * 3}Team {i} sits in building {i} and the reference of this vacancy is {i * 7919}."


def test_a_career_page_link_says_which_hiring_system_it_is():
    assert boards.board("https://job-boards.greenhouse.io/northwind/jobs/1")["kind"] == "greenhouse"
    assert boards.board("https://jobs.eu.lever.co/contoso") == {"kind": "lever", "name": "Contoso", "key": "contoso", "eu": "eu."}
    wd = boards.board("https://fabrikam.wd3.myworkdayjobs.com/en-US/External_Careers")
    assert (wd["key"], wd["wd"], wd["site"]) == ("fabrikam", "wd3", "External_Careers")
    assert boards.board("northwind.jobs.personio.de")["kind"] == "personio" and boards.board("https://northwind.lu/careers") is None
    links = boards.clean_links("https://jobs.lever.co/contoso\nhttps://northwind.lu/careers, jobs.lever.co/contoso/abc northwind.recruitee.com")
    assert links == ["https://jobs.lever.co/contoso", "https://northwind.recruitee.com"], "unreadable pages and the same company twice are left out"
    assert clean_profile({"roles": "Data Analyst", "companies": "https://jobs.ashbyhq.com/northwind"})["companies"] == ["https://jobs.ashbyhq.com/northwind"]


def test_each_hiring_system_is_read_its_own_way():
    feeds = {
        "boards-api.greenhouse.io": {"jobs": [
            {"id": 7, "title": "Data Scientist (m/f/d)", "company_name": "Northwind", "location": {"name": "Luxembourg"},
             "absolute_url": "https://job-boards.greenhouse.io/northwind/jobs/7", "first_published": "2026-11-03T10:00:00-05:00",
             "content": "&lt;h2&gt;What you do&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;Forecast demand&lt;/li&gt;&lt;/ul&gt;"},
            {"id": 8, "title": "Data Scientist", "location": {"name": "Austin, TX"}, "absolute_url": "https://x/8"},
            {"id": 9, "title": "Office Manager", "location": {"name": "Luxembourg"}, "absolute_url": "https://x/9"}]},
        "api.lever.co": [{"id": "ab-1", "text": "Data Analyst", "categories": {"location": "Esch-sur-Alzette"}, "createdAt": 1794182400000,
                          "hostedUrl": "https://jobs.lever.co/contoso/ab-1", "descriptionPlain": "Reports for the bank.",
                          "lists": [{"text": "You bring", "content": "<li>SQL</li><li>Power BI</li>"}], "additionalPlain": "Hybrid."}],
        "api.ashbyhq.com": {"jobs": [{"id": "x1", "title": " Data Analyst ", "location": "Luxembourg", "isListed": True, "descriptionPlain": "Analyse.",
                                      "jobUrl": "https://jobs.ashbyhq.com/n/x1", "publishedAt": "2026-11-01T08:00:00+00:00"},
                                     {"id": "x2", "title": "Data Analyst", "location": "Luxembourg", "isListed": False,
                                      "jobUrl": "https://jobs.ashbyhq.com/n/x2"}]},
        "recruitee.com": {"offers": [{"id": 5, "title": "Analyste de données", "city": "Luxembourg", "country": "Luxembourg", "company_name": "Fabrikam",
                                      "careers_url": "https://fabrikam.recruitee.com/o/a", "published_at": "2026-11-10 07:45:05 UTC",
                                      "description": "<p>Vous analysez.</p>", "requirements": "<ul><li>SQL</li></ul>"}]},
        "smartrecruiters.com": {"content": [{"id": "744", "name": "Data Scientist ", "company": {"name": "Tailspin"},
                                             "releasedDate": "2026-11-10T18:49:23.111Z", "location": {"city": "Luxembourg", "country": "lu"}}]},
    }
    asked = []

    def get(url):
        asked.append(url)
        if "personio" in url:
            return """<workzag-jobs><position><id>12</id><office>Luxembourg</office><name>Data Analyst (d/f/m)</name>
                <jobDescriptions><jobDescription><name>Your tasks</name><value>&lt;p&gt;Clean data&lt;/p&gt;</value></jobDescription></jobDescriptions>
                <createdAt>2026-11-11T17:43:42+00:00</createdAt></position>
                <position><id>13</id><office>Berlin</office><name>Data Analyst</name></position></workzag-jobs>"""
        return json.dumps(next(v for k, v in feeds.items() if k in url))

    def read(link):
        return boards.jobs(boards.board(link), PROFILE, get, None)

    gh = read("https://job-boards.greenhouse.io/northwind")
    assert [f["id"] for f in gh] == ["gh-7"], "the right title in the wrong country, and the wrong title in the right one, both stay out"
    assert gh[0]["source"] == "Company site" and gh[0]["posted"] == "2026-11-03" and gh[0]["text"] == "What you do\n• Forecast demand"
    lever = read("https://jobs.lever.co/contoso")[0]
    assert lever["company"] == "Contoso" and "You bring\n• SQL\n• Power BI" in lever["text"] and lever["text"].endswith("Hybrid.")
    assert [f["id"] for f in read("https://jobs.ashbyhq.com/northwind")] == ["ab-x1"], "a job the company took off its list is not a find"
    rec = read("https://fabrikam.recruitee.com")[0]
    assert rec["company"] == "Fabrikam" and rec["posted"] == "2026-11-10" and rec["text"] == "Vous analysez.\n• SQL"
    per = read("https://northwind.jobs.personio.de")
    assert len(per) == 1 and per[0]["link"] == "https://northwind.jobs.personio.de/job/12" and per[0]["text"] == "Your tasks\nClean data"
    sr = read("https://jobs.smartrecruiters.com/Tailspin")
    assert len(sr) == 1 and sr[0]["link"] == "https://jobs.smartrecruiters.com/Tailspin/744", "found under both job titles, kept once"
    assert sum("smartrecruiters" in u for u in asked) == 2 and "q=Data+Scientist" in asked[-2]

    bodies = []

    def post(url, body):
        bodies.append((url, body))
        return json.dumps({"jobPostings": [
            {"title": "Data Analyst", "externalPath": "/job/Luxembourg/Data-Analyst_R-1", "locationsText": "2 Locations",
             "postedOn": "Posted 30+ Days Ago"},
            {"title": "Data Analyst", "externalPath": "/job/Paris/Data-Analyst_R-2", "locationsText": "Paris", "postedOn": "Posted Today"}]})
    wd = boards.jobs(boards.board("https://fabrikam.wd3.myworkdayjobs.com/Careers"), PROFILE, None, post)
    assert [f["id"] for f in wd] == ["wd-fabrikam-R-1"]
    assert wd[0]["link"] == "https://fabrikam.wd3.myworkdayjobs.com/Careers/job/Luxembourg/Data-Analyst_R-1"
    assert bodies[0] == ("https://fabrikam.wd3.myworkdayjobs.com/wday/cxs/fabrikam/Careers/jobs",
                         {"appliedFacets": {}, "limit": 20, "offset": 0, "searchText": "Data Scientist Luxembourg"})
    feed = lambda url: json.dumps({"jobPostingInfo": {"jobDescription": "<p>Reports.</p>"}}) if "/wday/cxs/fabrikam/Careers/job/" in url else ""
    assert boards.read(wd[0]["link"], feed) == "Reports." and boards.read("https://northwind.lu/job/1", lambda url: "") is None


def test_the_search_reads_career_pages_first_and_more_than_one_page_of_linkedin():
    def li(n, start):
        one = lambda k: f"""<li><div data-entity-urn="urn:li:jobPosting:{k}">
            <a class="base-card__full-link" href="https://lu.linkedin.com/jobs/view/x-{1000000 + k}"></a>
            <h3 class="base-search-card__title">Data Scientist {k}</h3><h4 class="base-search-card__subtitle">Co {k}</h4></div></li>"""
        return "".join(one(start + i) for i in range(n))
    asked, naps = [], []

    def fetch(url):
        asked.append(url)
        if "lever" in url:
            return json.dumps([{"id": "a", "text": "Data Scientist 3", "categories": {"location": "Luxembourg"}, "hostedUrl": "https://jobs.lever.co/co3/a",
                                "descriptionPlain": "x"}])
        return li(10, 0) if "start=0" in url else li(4, 10) if "start=10" in url else ""
    report = {}
    out = discover.search({"roles": ["Data Scientist"], "where": ["Luxembourg"], "companies": ["https://jobs.lever.co/co-3"]}, fetch=fetch,
                          sleep=naps.append, sources=["linkedin", "boards"], report=report)
    assert sum("keywords=Data+Scientist" in u for u in asked) == 2, "a page that is not full is the last one"
    assert len(out) == 14 and out[0]["source"] == "Company site", "the employer's own posting stays, the copy on LinkedIn goes"
    assert report == {"Company sites": {"found": 1, "ok": True}, "LinkedIn": {"found": 13, "ok": True}}
    assert naps == [3.0] * 3, "a longer pause between two requests to LinkedIn: the other names of the job get one page each"


def test_a_busy_site_gets_one_more_try(monkeypatch):
    class Answer:
        def __init__(self, status, wait=""):
            self.status_code, self.headers, self.text = status, {"Retry-After": wait}, "page"

        def raise_for_status(self):
            if self.status_code >= 400:
                raise requests.HTTPError(str(self.status_code))
    naps = []
    answers = iter([Answer(429, "3"), Answer(200)])
    assert ingest._ask(lambda: next(answers), sleep=naps.append) == "page" and naps == [3]
    answers = iter([Answer(503, "600"), Answer(503)])
    with pytest.raises(requests.HTTPError):
        ingest._ask(lambda: next(answers), sleep=naps.append)
    assert naps == [3, 10], "never longer than ten seconds, never a third try"
    answers = iter([Answer(404)])
    with pytest.raises(requests.HTTPError):
        ingest._ask(lambda: next(answers), sleep=naps.append)
    assert len(naps) == 2, "a page that is not there is not asked for again"


def test_the_same_posting_on_two_sites_is_told_by_its_words():
    a = posting(BI, 1)
    docs = [("one", a), ("copy", a.replace("Team 1", "Our team").replace("finance team", "finance department")), ("other", posting(ML, 2)),
            ("short", "Data Analyst")]
    pairs = insights.twins(docs)
    assert [(x, y) for x, y, _ in pairs] == [("one", "copy")] and pairs[0][2] > 0.9
    assert insights.twins([("a", posting(BI, 1)), ("b", posting(BI, 2) + ML)]) == [], "two jobs in one department are still two jobs"


def test_the_market_is_followed_from_week_to_week():
    from datetime import date
    today = date(2026, 11, 25)  # a Wednesday: its week began on the 23rd
    rows = [{"title": "Data Analyst", "text": posting(BI, i), "company": "Contoso", "score": 50, "day": "2026-10-06"} for i in range(12)]
    rows += [{"title": "Machine Learning Engineer", "text": posting(ML, i), "company": "Northwind", "score": 80, "day": "2026-11-17"} for i in range(12)]
    rows += [{"title": "Data Analyst", "text": "", "company": "Fabrikam", "score": 65, "day": "2026-11-24"}, {"title": "Old", "text": "", "day": "2025-01-01"},
             {"title": "No day", "text": ""}]
    t = insights.trend(rows, mine=["Python", "PyTorch", "Machine learning"], today=today, since="2026-11-10", top=20)
    assert t["n"] == 25 and t["read"] == 24 and len(t["weeks"]) == 12 and insights.trend([], today=today) == {"n": 0}
    last, week = t["weeks"][-1], {w["week"]: w for w in t["weeks"]}
    assert last == {"week": "2026-11-23", "n": 1, "fit": 1, "early": False, "open": True}
    assert week["2026-10-05"]["early"] and week["2026-10-05"]["n"] == 12 and not week["2026-11-09"]["early"], "seen only if still open when the watching began"
    assert t["fit"] == {"now": 13, "before": 0}
    by = {s["name"]: s for s in t["skills"]}
    assert by["Power BI"]["now"] == 0 and by["Power BI"]["before"] == 100 and by["Power BI"]["change"] == -100 and not by["Power BI"]["have"]
    assert by["PyTorch"]["change"] == 100 and by["PyTorch"]["have"] and by["PyTorch"]["weeks"][-2] == 100 and by["PyTorch"]["weeks"][-1] is None
    fields = {f["name"]: f["change"] for f in t["fields"]}
    assert fields["ML engineering"] == 100 and fields["Analytics and BI"] == -100
    assert t["cover"]["now"] > t["cover"]["before"], "the newer postings name more of what you show"
    assert t["employers"] == [{"name": "Contoso", "n": 12, "best": 50}, {"name": "Northwind", "n": 12, "best": 80}], \
        "who posted most in the last eight weeks; one posting is no pattern, so Fabrikam is left out"


def test_the_market_counts_what_postings_ask_for():
    rows = [{"title": "Data Analyst", "text": posting(BI, i) + "Fluent French is required. At least 2 years of experience.", "source": "jobs.lu", "score": 50,
             "state": "new"} for i in range(8)]
    rows += [{"title": "Machine Learning Engineer", "text": posting(ML, i), "source": "LinkedIn", "score": 80, "state": "saved" if i < 2 else "new"}
             for i in range(8)]
    rows.append({"title": "Data Analyst", "text": "too short to say anything", "source": "LinkedIn", "score": 10, "state": "new"})
    m = insights.market(rows, mine=["Python", "SQL", "PyTorch", "scikit-learn", "Machine learning", "NLP", "Deep learning", "LLMs", "Excel", "Tableau"],
                        spoken=["English"])
    assert m["n"] == 16 and insights.market([]) == {"n": 0}
    by = {s["name"]: s for s in m["skills"]}
    assert by["SQL"] == {"name": "SQL", "n": 8, "share": 50, "have": True, "only": 0}
    assert by["Power BI"]["have"] is False and by["Power BI"]["only"] == 8, "learn Power BI and eight postings are covered"
    assert [s["name"] for s in m["learn"]] == ["Power BI", "Docker"]
    assert m["languages"] == [{"name": "French", "n": 8, "share": 50, "spoken": False}]
    assert {y["label"]: y["n"] for y in m["years"]} == {"Not stated": 8, "Up to 1 year": 0, "2 years": 8, "3 to 4 years": 0, "5 or more": 0}
    assert m["sites"][0] == {"name": "LinkedIn", "n": 8, "fit": 8, "saved": 2, "share": 100}
    kinds = m["kinds"]
    assert len(kinds) == 2 and {k["n"] for k in kinds} == {8}
    ml = next(k for k in kinds if k["titles"] == ["Machine Learning Engineer"])
    assert ml["score"] == 80 and set(ml["skills"]) <= {"Python", "PyTorch", "scikit-learn", "Machine learning", "NLP", "LLMs", "Docker", "Deep learning"}
    assert insights.kinds(rows[:5]) == [], "five postings are too few to speak of kinds"


def test_taste_learns_from_what_you_saved_and_skipped():
    few = insights.Taste([posting(ML, 1)], [posting(BI, 1)])
    assert not few.ready and few.api()["need"] == 5 and few.scores(["x"]) == [None]
    liked = [insights.Taste.doc("Machine Learning Engineer", posting(ML, i)) for i in range(6)]
    passed = [insights.Taste.doc("Reporting Analyst", posting(BI, i)) for i in range(6)]
    t = insights.Taste(liked, passed)
    assert t.ready and t.right == 12 and t.auc == 1.0 and t.api()["of"] == 12
    yes, no = t.scores([insights.Taste.doc("ML Engineer", posting(ML, 99)), insights.Taste.doc("Analyst", posting(BI, 99))])
    assert yes > 70 > 30 > no
    assert "pytorch" in t.pull or "machine learning" in t.pull or "learning" in t.pull
    assert any(w in t.push for w in ("power bi", "reporting", "excel", "dashboards", "bi"))


def test_the_app_folds_copies_and_shows_the_market(tmp_path):
    text = posting(BI, 1)

    def card(num, title, company):
        return f"""<li><div data-entity-urn="urn:li:jobPosting:{num}"><a class="base-card__full-link" href="https://lu.linkedin.com/jobs/view/x-{num}"></a>
            <h3 class="base-search-card__title">{title}</h3><h4 class="base-search-card__subtitle">{company}</h4>
            <span class="job-search-card__location">Luxembourg</span></div></li>"""

    def fetch(url):
        if "seeMoreJobPostings" in url:
            return card(1111111, "Data Analyst", "Northwind") + card(2222222, "Reporting Analyst", "Northwind Group Services")
        if "jobPosting/" in url:  # both cards lead to the same text: one job under two titles
            who = "Northwind" if "1111111" in url else "Northwind Group Services"
            return f"""<a class="topcard__org-name-link">{who}</a><h1 class="top-card-layout__title">Analyst</h1>
                <div class="show-more-less-html__markup"><p>{text}</p></div>"""
        raise RuntimeError("down")
    a = create_app(tmp_path / "a.db", fetch=fetch, wiki_get=None, geo_get=None, env={})
    c = signed_in(a)
    saved = c.put("/api/settings", json={"profile": {"roles": "Data Analyst", "where": "Luxembourg",
                                                     "companies": "https://jobs.lever.co/northwind\nhttps://northwind.lu/jobs"}}).json()
    assert saved["profile"]["companies"] == ["https://jobs.lever.co/northwind"]
    found = c.post("/api/finds/search").json()
    assert len(found["items"]) == 2 and found["sources"]["Company sites"] == {"found": 0, "ok": False}, "its feed did not answer; the rest still did"
    assert all(f["taste"] is None for f in found["items"]), "nothing saved or skipped yet, so no guess"
    first = c.post("/api/finds/li-1111111/read").json()
    assert first["read"] and "same" not in first
    second = c.post("/api/finds/li-2222222/read").json()
    assert second["same"] == "Data Analyst at Northwind (LinkedIn)"
    assert [f["id"] for f in c.get("/api/finds").json()["items"]] == ["li-1111111"]
    assert c.post("/api/finds/search").json()["added"] == 0, "the copy is remembered and does not come back"
    m = c.get("/api/market").json()
    assert m["n"] == 1 and m["folded"] == 1 and m["skills"][0]["n"] == 1 and m["taste"] == {
        "ready": False, "liked": 0, "passed": 0, "need": 5, "right": None, "of": 0, "auc": None, "pull": [], "push": []}
    helper = c.post("/api/people/invite", json={"name": "Mum"}).json()
    from fastapi.testclient import TestClient
    h = TestClient(a)
    assert h.post("/api/auth/join", json={"token": helper["token"], "password": "another horse"}).status_code == 200
    assert h.get("/api/market").status_code == 403
