import re
import sqlite3
from email.message import EmailMessage

from conftest import signed_in
from fastapi.testclient import TestClient

from shortlist import geo, mail
from shortlist.score import explain
from shortlist.server import create_app

ME = "jobs@example.com"
POINTS = {"luxembourg": [{"lat": "49.6116", "lon": "6.1319"}], "esch-sur-alzette": [{"lat": "49.4958", "lon": "5.9806"}]}


def fake_geo(calls=None):
    def get(url, params=None, headers=None, timeout=None):
        if calls is not None:
            calls.append(params["q"])
        return type("R", (), {"json": lambda self: POINTS.get(params["q"], [])})()
    return get


def raw(uid, sender, to, subject, body, day="Mon, 03 Nov 2026 10:00:00 +0100"):
    m = EmailMessage()
    m["From"], m["To"], m["Subject"], m["Date"], m["Message-ID"] = sender, to, subject, day, f"<m{uid}@test>"
    m.set_content(body)
    return m.as_bytes()


class FakeImap:
    """Just enough of imaplib.IMAP4_SSL for Gmail: INBOX, All Mail with X-GM-RAW search, read only."""

    def __init__(self, messages, password="right"):
        self.messages, self.password, self.folder = messages, password, None  # (uid, sent, bytes)
        self.capabilities = ("IMAP4REV1", "X-GM-EXT-1")

    def __call__(self, host, port):
        return self

    def login(self, user, pw):
        if pw != self.password:
            raise mail.imaplib.IMAP4.error("bad login")

    def list(self):
        return "OK", [b'(\\HasNoChildren) "/" "INBOX"', b'(\\All \\HasNoChildren) "/" "[Gmail]/All Mail"',
                      b'(\\HasNoChildren \\Sent) "/" "[Gmail]/Sent Mail"']

    def select(self, folder, readonly=False):
        assert readonly, "the app must never change the mailbox"
        self.folder = folder.strip('"')
        return "OK", [b"1"]

    def uid(self, cmd, *args):
        if cmd == "FETCH":
            uid = args[0].decode() if isinstance(args[0], bytes) else args[0]
            assert args[1] == "(BODY.PEEK[])"
            return "OK", [(b"1 (BODY[] {n}", next(b for u, _, b in self.messages if str(u) == uid))]
        if args[0] == "UID":
            low = int(args[1].split(":")[0])
            hits = [u for u, sent, _ in self.messages if not sent and u >= low]
        else:
            q = args[1][1:-1].replace('\\"', '"')
            sent = not q.startswith("-")
            words = re.search(r'"(.+)"', q).group(1).lower()
            hits = [u for u, s, b in self.messages if s == sent and words in b.decode().lower()]
        return "OK", [" ".join(map(str, hits)).encode()]

    def logout(self):
        pass


def test_haversine_and_cached_geocoding(tmp_path):
    assert round(geo.haversine_km((49.6116, 6.1319), (49.4958, 5.9806))) == 17  # Luxembourg City to Esch-sur-Alzette
    calls = []
    g = geo.Geocoder(sqlite3.connect(tmp_path / "g.db"), get=fake_geo(calls), pause=0)
    assert g.distance_km("Luxembourg", "Esch-sur-Alzette") == 17
    assert g.distance_km("Luxembourg", "Esch-sur-Alzette") == 17 and len(calls) == 2, "answers are cached"
    assert g.locate("Nowhere at all") is None and g.locate("Nowhere at all") is None and len(calls) == 4, "misses too"
    assert g.locate("Remote, Europe") is None and len(calls) == 4


def test_a_bare_place_name_is_the_one_nearest_home(tmp_path):
    from types import SimpleNamespace
    found = {"luxembourg": [("49.6116", "6.1319")], "belval": [("49.2", "-1.1"), ("49.5", "5.95")],
             "belvaux, luxembourg": [("50.1", "5.2"), ("49.51", "5.93")]}

    def get(url, params=None, **kw):
        return SimpleNamespace(json=lambda: [{"lat": a, "lon": b} for a, b in found.get(params["q"], [])][:params["limit"]])

    g = geo.Geocoder(sqlite3.connect(tmp_path / "g.db"), get=get, pause=0)
    assert g.distance_km("Luxembourg", "Belval") < 30, "not the Belval in Normandy"
    assert g.distance_km("Luxembourg", "Belvaux, Luxembourg") < 30, "not the one in the Belgian province of that name"
    assert g.distance_km("Luxembourg", "Belval Campus") < 30, "a campus is where its town is"


def test_explain_says_why():
    r = {"seniority": "intern", "domain": "data_science", "work_setup": "Hybrid", "distance_km": 12, "sim": 0.4,
         "languages_required": ["English", "Dutch"], "location": "Luxembourg"}
    parts = {p["key"]: p for p in explain(r)}
    assert parts["distance"]["note"] == "12 km from home." and parts["distance"]["tone"] == "good"
    assert parts["languages"]["points"] == -15 and "Dutch" in parts["languages"]["note"]
    assert {p["key"]: p for p in explain({**r, "languages_required": ["Dutch"]}, spoken=["English", "Dutch"])}["languages"]["tone"] == "good"


def test_shared_jobs_and_evidence():
    msgs = [mail.parse_message(1, raw(1, "Maria <mama@example.com>", ME, "[Shortlist] Mama: Data Analyst at Contoso",
                                      "https://lu.indeed.com/viewjob?jk=abc\n\nThis one is close to home\n\nSent with Shortlist")),
            mail.parse_message(2, raw(2, "news@example.com", ME, "Weekly news", "Read more https://example.com/blog/post")),
            mail.parse_message(3, raw(3, "Tom <tom@example.com>", ME, "Fwd: job", "Look https://careers.fabrikam.example/jobs/42"))]
    items = mail.shared_jobs(msgs, ME)
    assert [(i["link"], i["by"]) for i in items] == [("https://lu.indeed.com/viewjob?jk=abc", "Mama"),
                                                      ("https://careers.fabrikam.example/jobs/42", "Tom")]
    assert items[0]["note"] == "This one is close to home" and items[0]["title"] == "Data Analyst at Contoso"

    sent = [mail.parse_message(5, raw(5, ME, "hr@contoso.example", "Application Data Analyst", "Dear Contoso team, please find my CV."))]
    got = [mail.parse_message(6, raw(6, "hr@contoso.example", ME, "Re: Application", "We would like to invite you to an interview.")),
           mail.parse_message(7, raw(7, "jobs-noreply@linkedin.com", ME, "Jobs at Contoso", "New jobs at Contoso")),
           mail.parse_message(8, raw(8, "noreply@myworkday.example", ME, "Contoso", "Unfortunately your application was not selected."))]
    assert [e["kind"] for e in mail.evidence(sent, got, ME)] == ["sent", "interview", "rejection"]


def test_check_mail_adds_shared_jobs_and_marks_applications(tmp_path):
    def fetch(url):
        raise RuntimeError("blocked")
    box = FakeImap([
        (1, False, raw(1, "Maria <mama@example.com>", ME, "[Shortlist] Mama: Data Analyst - Contoso Bank - Luxembourg",
                       "https://lu.indeed.com/viewjob?jk=abc\n\nFor you!")),
        (2, True, raw(2, ME, "hr@contoso.example", "My application: Data Analyst", "Dear Contoso Bank team, attached my CV.",
                      day="Tue, 04 Nov 2026 09:00:00 +0100")),
        (3, False, raw(3, "hr@contoso.example", ME, "Your application at Contoso Bank",
                       "Thank you. Unfortunately we decided to move forward with other candidates.", day="Fri, 07 Nov 2026 09:00:00 +0100")),
    ])
    c = signed_in(create_app(tmp_path / "m.db", fetch=fetch, wiki_get=None, geo_get=None, imap_factory=box))
    assert c.post("/api/mail/check").json()["ok"] is False, "not set up yet"
    c.put("/api/settings", json={"mail_address": ME, "mail_password": "rig ht"})
    assert c.post("/api/mail/check").json() == {"ok": True, "added": 1, "applied": 1, "replies": 1, "message": ""}
    j = c.get("/api/jobs").json()[0]
    assert (j["company"], j["addedBy"], j["status"], j["appliedOn"], j["repliedOn"]) == ("Contoso Bank", "Mama", "Rejected", "2026-11-04", "2026-11-07")
    kinds = [e["kind"] for e in c.get(f"/api/jobs/{j['id']}").json()["events"]]
    assert kinds.count("Rejection") == 1 and "Email sent" in kinds and "Note" in kinds

    inbox = c.get("/api/mails").json()
    assert inbox["unseen"] == 1 and [m["kind"] for m in inbox["mails"]] == ["rejection"]
    assert "Unfortunately we decided" in inbox["mails"][0]["body"] and inbox["mails"][0]["company"] == "Contoso Bank"
    assert inbox["mails"][0]["gmail"].endswith("rfc822msgid%3Am3@test")
    assert [m["kind"] for m in c.get("/api/mails?all=true").json()["mails"]] == ["rejection", "sent"]
    assert len(c.get(f"/api/jobs/{j['id']}").json()["mails"]) == 2
    assert c.post("/api/mails/seen", json={"jobId": j["id"]}).json()["unseen"] == 0

    again = c.post("/api/mail/check").json()
    assert (again["added"], again["applied"], again["replies"]) == (0, 0, 0), "nothing twice"
    assert c.get("/api/status").json()["mail"]["ready"] is True

    c.put("/api/settings", json={"mail_password": "wrong"})
    assert "refused" in c.post("/api/mail/check").json()["message"]


ALERT = """Indeed Job Alert
2 new data scientist jobs (Luxembourg)

Jobs 1-2 of 2 new jobs
See matching results on Indeed: https://lu.indeed.com/jobs?q=data+scientist&l=Luxembourg

Junior Data Scientist (m/f)
Northwind S.A. - Luxembourg
You build forecasting models with the data team…
Vor 2 Tagen
https://lu.indeed.com/rc/clk?jk=abc123&from=ja

Consultant DataStage
Europ IT Services - Luxembourg
Le consultant intégrera l'équipe Data…
Vor 1 Tag
https://lu.indeed.com/pagead/clk/dl?mo=r&ad=-6NYlbfk&xkcb=SoA

Nutzungsbedingungen: https://lu.indeed.com/legal?hl=de
"""


def test_an_indeed_job_alert_in_the_mailbox_goes_to_find(tmp_path):
    got = mail.indeed_alert(mail.parse_message(1, raw(1, "Indeed <donotreply@jobalert.indeed.com>", ME, "2 Jobs", ALERT)))
    assert [(f["id"], f["title"], f["company"], f["location"], f["posted"]) for f in got] == [
        ("indeed-abc123", "Junior Data Scientist (m/f)", "Northwind S.A.", "Luxembourg", "2026-11-01"),
        (got[1]["id"], "Consultant DataStage", "Europ IT Services", "Luxembourg", "2026-11-02")]
    assert got[0]["text"].startswith("You build") and got[0]["link"].endswith("jk=abc123&from=ja") and len(got[1]["id"]) == 19
    assert mail.indeed_alert(mail.parse_message(2, raw(2, "mama@example.com", ME, "look", ALERT))) == [], "only from Indeed itself"

    def fetch(url):
        raise RuntimeError("blocked")
    box = FakeImap([(1, False, raw(1, "Indeed <donotreply@jobalert.indeed.com>", ME, "2 Jobs", ALERT))])
    c = signed_in(create_app(tmp_path / "i.db", fetch=fetch, wiki_get=None, geo_get=None, imap_factory=box))
    c.put("/api/settings", json={"mail_address": ME, "mail_password": "right", "profile": {"roles": "Data Scientist", "levels": ["junior"]}})
    assert c.post("/api/mail/check").json()["found"] == 1, "the DataStage consultant is not a job you look for"
    assert c.get("/api/jobs").json() == [], "an alert is not somebody sending you a job"
    f = c.get("/api/finds").json()["items"][0]
    assert (f["id"], f["source"], f["company"], f["read"]) == ("indeed-abc123", "Indeed", "Northwind S.A.", False)
    assert "Indeed does not let" in c.post("/api/finds/indeed-abc123/read").json()["detail"]
    assert "found" not in c.post("/api/mail/check").json(), "the same alert is not read twice"


def test_settings_home_and_languages_rescore(tmp_path):
    c = signed_in(create_app(tmp_path / "s.db", wiki_get=None, geo_get=fake_geo()))
    jid = c.post("/api/jobs", json={"company": "Acme", "role": "Data Science Intern", "location": "Esch-sur-Alzette"}).json()["id"]
    st = c.put("/api/settings", json={"home": "Luxembourg", "languages": "English, Dutch"}).json()
    assert st["home"] == "Luxembourg" and st["languages"] == "English, Dutch"
    j = c.get(f"/api/jobs/{jid}").json()
    assert j["distanceKm"] == 17 and any(p["note"] == "17 km from home." for p in j["reasons"])


def test_map_and_travel_times(tmp_path):
    from types import SimpleNamespace

    from conftest import signed_in

    from shortlist import db
    from shortlist.server import create_app
    calls = []

    def get(url, params=None, **kw):
        calls.append(url)
        if "nominatim" in url:
            spot = {"lat": "49.71", "lon": "6.25"} if "junglinster" in params["q"] else {"lat": "49.61", "lon": "6.13"}
            return SimpleNamespace(json=lambda: [spot])
        minutes = {"routed-car": 21, "routed-bike": 50, "routed-foot": 240}[url.split("/")[3]]
        return SimpleNamespace(json=lambda: {"code": "Ok", "routes": [{"duration": minutes * 60, "distance": 16683,
                                                                      "geometry": {"coordinates": [[6.25, 49.71], [6.13, 49.61]]}}]})

    c = signed_in(create_app(tmp_path / "m.db", fetch=None, wiki_get=None, geo_get=get, env={}))
    con = db.connect(tmp_path / "m.db")
    db.upsert_job(con, {"id": "a", "company": "Northwind", "role": "Analyst", "location": "Luxembourg", "score": 70, "fit": "Good"})
    db.upsert_job(con, {"id": "b", "company": "Far", "role": "Analyst", "location": "Anywhere", "work_setup": "Remote"})
    assert c.get("/api/map").json() == {"home": None, "jobs": [{"id": "a", "company": "Northwind", "role": "Analyst", "score": 70, "fit": "Good",
                                                              "status": "To apply", "lat": 49.61, "lon": 6.13, "minutes": None}]}
    c.put("/api/settings", json={"home": "1 rue X, Junglinster"})
    m = c.get("/api/map").json()
    assert m["home"] == {"lat": 49.71, "lon": 6.25} and m["jobs"][0]["minutes"] == 21
    t = c.get("/api/jobs/a/travel").json()
    assert {k: v["minutes"] for k, v in t["modes"].items()} == {"car": 21, "bike": 50, "walk": 240}
    assert t["modes"]["car"]["km"] == 16.7 and t["modes"]["car"]["line"] == [[49.71, 6.25], [49.61, 6.13]]
    n = len(calls)
    c.get("/api/jobs/a/travel")
    assert len(calls) == n, "routes are kept, not asked for again"
    assert c.get("/api/jobs/b/travel").json()["modes"] == {}


def test_a_company_is_looked_for_under_every_name_it_goes_by():
    assert mail.names("PwC Luxembourg") == ["PwC Luxembourg", "PwC"]
    assert mail.names("Deloitte Tax & Consulting S.A R.L.") == ["Deloitte Tax & Consulting S.A R.L.", "Deloitte Tax & Consulting", "Deloitte"]
    assert mail.names("Banque de Luxembourg") == ["Banque de Luxembourg"], "what is left must still be a name"
    assert mail.names("Luxembourg Institute of Science and Technology (LIST)")[1:] == ["Luxembourg Institute of Science and Technology"]
    answer = mail.parse_message(1, raw(1, "anna@northwind.example", ME, "Next steps",
                                       "Hi, are you free on Tuesday to talk about the Junior Data Analyst role?"))
    assert mail.evidence([], [answer], ME) == [] and mail.evidence([], [answer], ME, role="Junior Data Analyst (m/f/d)")[0]["kind"] == "reply", \
        "a mail that names the job is an answer, even without the usual words"


def test_no_answer_goes_unseen_and_a_helper_reads_mail_only_when_allowed(tmp_path):
    box = FakeImap([
        (2, True, raw(2, ME, "jobs@pwc.example", "Application", "Dear PwC team, attached my CV.", day="Tue, 04 Nov 2026 09:00:00 +0100")),
        (3, False, raw(3, "talent@pwc.example", ME, "Thank you", "Dear Yann, thank you for your application at PwC.", day="Thu, 06 Nov 2026 09:00:00 +0100")),
        (4, False, raw(4, "hr@fabrikam.example", ME, "Your application", "We received your application and will come back to you.")),
        (5, False, raw(5, "news@shop.example", ME, "Winter sale", "Everything must go.")),
    ])
    a = create_app(tmp_path / "m.db", fetch=None, wiki_get=None, geo_get=None, imap_factory=box, env={})
    c = signed_in(a)
    c.put("/api/settings", json={"mail_address": ME, "mail_password": "right"})
    jid = c.post("/api/jobs", json={"company": "PwC Luxembourg", "role": "Junior AI Engineer"}).json()["id"]
    got = c.post("/api/mail/check").json()
    assert (got["applied"], got["replies"]) == (2, 0), "found although the mails say PwC and the job says PwC Luxembourg"
    inbox = c.get("/api/mails?all=true").json()
    assert [m["kind"] for m in inbox["mails"]] == ["confirmation", "sent"]
    assert [m["subject"] for m in inbox["loose"]] == ["Your application"], "an answer no saved job claims is kept, the newsletter is not"
    c.post("/api/mail/check")
    assert len(c.get("/api/mails").json()["loose"]) == 1, "and kept once"
    c.post("/api/mails/loose/dismiss", json={"msgid": inbox["loose"][0]["msgid"]})
    assert c.get("/api/mails").json()["loose"] == []

    mama = TestClient(a)
    token = c.post("/api/people/invite", json={"name": "Mama"}).json()["token"]
    mama.post("/api/auth/join", json={"token": token})
    seen = mama.get(f"/api/jobs/{jid}").json()
    assert seen["mails"] == [] and mama.get("/api/mails").status_code == 403
    assert {e["kind"] for e in seen["events"]} >= {"Email sent", "Applied"}
    assert not any("Application" in e["text"] or "Thank you" in e["text"] for e in seen["events"]), \
        "she sees that you applied, not the words of the mails"
    uid = next(p["id"] for p in c.get("/api/people").json() if p["name"] == "Mama")
    assert mama.post(f"/api/people/{uid}/mail", json={"allow": True}).status_code == 403, "only you decide that"
    assert c.post(f"/api/people/{uid}/mail", json={"allow": True}).json()["seesMail"] is True
    assert mama.get("/api/me").json()["seesMail"] is True and len(mama.get("/api/mails?all=true").json()["mails"]) == 2
    assert len(mama.get(f"/api/jobs/{jid}").json()["mails"]) == 2
    assert mama.post("/api/mails/seen", json={"jobId": jid}).status_code == 403 and mama.get("/api/letters").status_code == 403
    c.post(f"/api/people/{uid}/mail", json={"allow": False})
    assert mama.get("/api/mails").status_code == 403


def test_the_spam_folder_is_searched_for_answers_too():
    class WithSpam(FakeImap):
        def list(self):
            ok, rows = super().list()
            return ok, rows + [b'(\\HasNoChildren \\Junk) "/" "[Gmail]/Spam"']

        def uid(self, cmd, *args):
            if cmd == "SEARCH" and self.folder == "[Gmail]/Spam":
                return "OK", [b"9" if args[0] == "TEXT" and "Contoso" in args[1] else b""]
            if cmd == "FETCH" and self.folder == "[Gmail]/Spam":
                return "OK", [(b"1 (BODY[] {n}", raw(9, "hr@contoso.example", ME, "Interview", "We would like to invite you to an interview at Contoso."))]
            return super().uid(cmd, *args)
    with mail.Mailbox(ME, "right", factory=WithSpam([(3, False, raw(3, "hr@contoso.example", ME, "Your application at Contoso", "Thank you."))])) as box:
        assert sorted(m.subject for m in box.about("Contoso", sent=False)) == ["Interview", "Your application at Contoso"]
        assert box.about("Contoso", sent=True) == []


def test_a_mailbox_is_tried_before_it_is_saved(tmp_path):
    a = create_app(tmp_path / "c.db", fetch=None, wiki_get=None, geo_get=None, imap_factory=FakeImap([], password="abcdabcdabcdabcd"), env={})
    c = signed_in(a)
    go = lambda address, password, **kw: c.post("/api/mail/connect", json={"address": address, "password": password, **kw})
    assert "app password" in go("jill@gmail.com", "my normal password 1").json()["detail"]
    assert "Microsoft" in go("jill@hotmail.com", "abcdabcdabcdabcd").json()["detail"]
    assert go("jill@example.lu", "secret").status_code == 422, "an unknown provider needs its server"
    assert "refused" in go("jill@gmail.com", "aaaa bbbb cccc dddd").json()["detail"]
    assert not c.get("/api/status").json()["mail"]["ready"], "nothing is saved until it works"
    assert go("Jill@gmail.com", "abcd abcd abcd abcd").json() == {"ok": True, "address": "jill@gmail.com"}
    assert c.get("/api/status").json()["mail"]["ready"] and a.state.check_mail()["ok"]
    assert mail.provider("x@icloud.com")[2] == "imap.mail.me.com" and mail.provider("x@example.lu") is None
