import json
import sqlite3
from datetime import date, timedelta
from types import SimpleNamespace

import requests
from conftest import signed_in

from shortlist import brief, discover, ingest
from shortlist.extract import rule_extract, years_required
from shortlist.score import explain, total
from shortlist.server import create_app

POSTING = """About us
Northwind is a logistics software company in Luxembourg with 200 people.
What you'll do
• Build forecasting models in Python and track them with experiments.
• Design dashboards and reports in Power BI for the planning team.
• Present results to clients (e.g. in monthly workshops) and gather requirements.
Your profile
• Master's degree in Computer Science, Statistics or a related field. A PhD is a plus.
• At least 2 years of experience with machine learning in production.
• Fluent in English.
What we offer
• Hybrid work, two days at home.
"""
CV = """Yann Example
Data science MSc student looking for junior roles.
EDUCATION
Utrecht University | M.Sc. Applied Data Science | Sep 2026 - Aug 2027 (expected)
Maastricht University | B.Sc. Data Science and Artificial Intelligence | Sep 2023 - Jun 2026
SKILLS
Python, SQL, pandas, scikit-learn, PyTorch
"""


def card(num, title, company, place="Luxembourg, Luxembourg", day="2026-11-05"):
    return f"""<li><div class="base-card" data-entity-urn="urn:li:jobPosting:{num}">
      <a class="base-card__full-link" href="https://lu.linkedin.com/jobs/view/{title.lower().replace(' ', '-')}-at-x-{num}?position=1"></a>
      <h3 class="base-search-card__title">{title}</h3><h4 class="base-search-card__subtitle"><a>{company}</a></h4>
      <span class="job-search-card__location">{place}</span><time datetime="{day}">5 days ago</time></div></li>"""


def test_tasks_come_from_the_section_that_says_what_you_do():
    t = brief.tasks(POSTING)
    assert t[0] == "Build forecasting models in Python and track them with experiments"
    assert len(t) == 3 and "e.g. in monthly workshops" in t[2], "the dot in e.g. does not end the sentence"
    assert not any("Hybrid" in x or "Master" in x for x in t)


def test_tasks_from_a_list_on_one_line_and_from_plain_sentences():
    one_line = ("Your Tasks:\nResponsible for data analysis services to support the business / Working closely with the investment team "
                "to produce accurate input data / Supporting client enquiries by analysing data from investment databases / "
                "Maintaining the databases of third-party providers\nYour Profile:\nBachelor's degree")
    assert len(brief.tasks(one_line)) == 4
    flat = "We are a bank. You will build the credit risk models of the group and explain them to the regulator. You will also mentor interns."
    assert brief.tasks(flat)[0].startswith("You will build the credit risk models")
    assert brief.tasks("Call us.") == []


def test_mix_says_what_kind_of_work_fills_the_day():
    parts = brief.mix(POSTING)
    assert sum(p["share"] for p in parts) == 100 and parts[0]["share"] >= parts[-1]["share"]
    assert {"modelling", "analysis", "people"} <= {p["key"] for p in parts}
    assert brief.mix("A nice job.") == []


def test_degree_asked_takes_the_lowest_level_that_is_enough():
    d = brief.degree_asked(POSTING)
    assert d["level"] == "master" and d["related"] and "Computer science" in d["fields"], "the PhD is only a plus"
    assert brief.degree_asked("Bachelor's or Master's in economics")["level"] == "bachelor"
    assert brief.degree_asked("Diplôme Master (Bac+5) ou École d'Ingénieur en informatique")["level"] == "master"
    assert brief.degree_asked("You master data pipelines. Join our scrum master.") is None
    assert brief.degree_asked("You are currently pursuing a Master's degree in data science.")["student"]


def test_degree_asked_reads_postings_that_arrive_as_one_line():
    one_line = ("About the Role We are looking for a curious student to join our Finance team. " * 4 + "Your Profile "
                "• Currently pursuing a degree in Data Analytics, Computer Science, or a related field. • Strong interest in data.")
    d = brief.degree_asked(one_line)
    assert d["level"] == "degree" and d["student"] and d["quote"].startswith("Currently pursuing a degree")
    glued = "You will work with teams globally.You would be a great fit if you have:- Bachelor's degree or equivalent- SQL " + "and more " * 60
    assert brief.degree_asked(glued)["level"] == "bachelor"
    assert brief.degree_asked("Diplôme universitaire (Bac +3 ou plus) à orientation mathématique ou informatique")["level"] == "bachelor"
    assert brief.degree_asked("Niveau d'études minimum Bac + 4")["level"] == "master"
    assert brief.degree_asked("A Master's degree is a plus.") is None
    assert brief.degree_asked("High degree of autonomy. Six-degree-of-freedom estimators.") is None
    assert brief.degree_asked("We are seeking a motivated PhD candidate to join the project.") is None


def test_degrees_are_read_from_the_education_lines_of_a_cv():
    mine = brief.degrees(CV, today=date(2026, 11, 10))
    assert [(d["level"], d["done"]) for d in mine] == [("master", False), ("bachelor", True)], "the summary line is not a degree"
    assert mine[0]["field"] == "Applied Data Science" and mine[0]["year"] == 2027
    assert brief.degree_label(mine[1]) == "BSc Data Science and Artificial Intelligence"


def test_degrees_are_found_when_the_school_and_the_degree_sit_on_two_lines():
    school_first = """Yann Example
Data science MSc student seeking a junior role.
Education
Utrecht UniversitySep 2026 – Aug 2027 (expected)
M.Sc. Applied Data Science Utrecht, Netherlands
Maastricht UniversitySep 2023 – Jun 2026
B.Sc. Data Science and Artificial Intelligence Maastricht, Netherlands
• Thesis on recommender systems
Experience
Webmaster, Student Association Oct 2024 – Sep 2026
"""
    mine = brief.degrees(school_first, today=date(2026, 11, 19))
    assert [(d["level"], d["field"], d["done"], d["year"]) for d in mine] == [
        ("master", "Applied Data Science", False, 2027), ("bachelor", "Data Science and Artificial Intelligence", True, 2026)]
    degree_first = "Education\nMSc Statistics\nLeiden University, 2019 – 2021\nBSc Mathematics\nGhent University, 2016 – 2019\n"
    assert [(d["level"], d["year"]) for d in brief.degrees(degree_first, today=date(2026, 11, 19))] == [("master", 2021), ("bachelor", 2019)]


def test_degree_fit_compares_what_is_asked_with_what_you_have():
    mine = brief.degrees(CV, today=date(2026, 11, 10))
    ask = lambda level, **kw: {"level": level, "fields": [], "related": True, "student": False, "quote": "", **kw}
    assert brief.degree_fit(None, mine) is None
    assert brief.degree_fit(ask("bachelor"), mine)["tone"] == "good"
    unfinished = brief.degree_fit(ask("master"), mine)
    assert unfinished["tone"] == "ok" and "expected 2027" in unfinished["note"]
    assert brief.degree_fit(ask("master", student=True), mine)["tone"] == "good", "a student job wants a running degree"
    assert brief.degree_fit(ask("phd"), mine)["tone"] == "bad"
    off = brief.degree_fit(ask("bachelor", fields=["Business"], related=False), mine)
    assert off["tone"] == "ok" and "not yours" in off["note"]
    assert brief.degree_fit(ask("bachelor"), [])["tone"] == "ok"


def test_years_take_the_lower_end_of_a_range():
    assert years_required("entre 2 et 5 ans d'expérience pratique") == 2
    assert years_required("vous disposez de 3 à 8 ans d'expérience en analyse") == 3
    assert rule_extract("", "Data Analyst Sénior h/f")["seniority"] == "senior"


def test_score_follows_what_you_asked_for():
    profile = {"roles": ["Data Analyst"], "levels": ["junior"], "setup": "Remote", "years": 0}
    r = {"role": "Junior Data Analyst (m/f)", "seniority": "junior", "domain": "analytics", "work_setup": "Remote", "distance_km": 10, "sim": 0.2}
    parts = {p["key"]: p for p in explain(r, profile=profile)}
    assert parts["field"]["points"] == 35 and parts["level"]["points"] == 25 and parts["setup"]["points"] == 10
    assert {p["key"]: p for p in explain(r)}["field"]["points"] == 18, "without wishes the general weights apply"
    other = {p["key"]: p for p in explain({**r, "role": "Data Engineer", "domain": "data_engineering"}, profile=profile)}
    assert other["field"]["points"] == 15 and "not the field" in other["field"]["note"]


def test_a_job_is_weighed_against_what_you_did():
    mine = [{"key": "modelling", "share": 70}, {"key": "software", "share": 30}]
    r = {"role": "Data Scientist", "domain": "data_science", "have": ["Python", "PyTorch", "SQL"], "need": ["Spark"], "depth": 0.6, "my_mix": mine}
    cv = lambda row: next(p for p in explain(row) if p["key"] == "cv")
    close = cv({**r, "mix": [{"key": "modelling", "share": 80}, {"key": "people", "share": 20}]})
    apart = cv({**r, "mix": [{"key": "analysis", "share": 90}, {"key": "people", "share": 10}]})
    assert close["max"] == 20 and close["points"] > apart["points"], "the same skills count more in a job like the work you did"
    assert close["note"] == "Your CV and projects show 3 of the 4 skills it names. Mostly modelling, like what you did."
    assert apart["note"].endswith("Mostly analysis and reporting; you did mostly modelling.")
    assert cv({**r, "depth": 0.25, "mix": None})["points"] < cv({**r, "depth": 0.75, "mix": None})["points"], "skills you used often weigh more"
    few = cv({**r, "have": ["Python"], "need": [], "mix": mine})
    assert few["points"] == 14 and few["note"].startswith("It names too few skills to compare.")
    assert cv({**r, "has_cv": False})["points"] == 0
    assert cv({"role": "Data Scientist", "posting_text": "", "sim": 0.01})["points"] == 10, "a posting nobody read yet is not held against the job"
    from shortlist.skills import depth
    evidence = "Skills: Python, SQL, PyTorch\nBuilt a recommender in Python with PyTorch\nfridgy: a pantry app, Python and FastAPI\n"
    assert depth(["Python", "SQL"], ["Python", "SQL", "Spark"], evidence) == (3 + 1) / 9


def test_experience_is_weighed_against_your_own_years():
    r = {"role": "Data Scientist", "seniority": "unknown", "domain": "data_science", "work_setup": "Hybrid", "years_required": 4}
    new = explain(r, profile={"roles": ["Data Scientist"], "years": 0})
    exp = next(p for p in new if p["key"] == "experience")
    assert exp["tone"] == "bad" and exp["note"] == "Asks for 4 years of experience. You have under 1 year."
    assert total(new, r, {"years": 0}) <= 35
    seasoned = {"roles": ["Data Scientist"], "years": 3}
    assert next(p for p in explain(r, profile=seasoned) if p["key"] == "experience")["tone"] == "good"
    assert total(explain(r, profile=seasoned), r, seasoned) > 35


def test_text_lines_keeps_headings_and_bullets_apart():
    html = "<div><strong>What you'll do</strong><br><ul><li>Build <b>models</b></li><li>Ship them</li></ul><p>Apply now.</p></div>"
    assert ingest.text_lines(html).splitlines() == ["What you'll do", "• Build models", "• Ship them", "Apply now."]


def test_search_reads_result_cards_once_each():
    page = card(111, "Data Scientist", "Northwind") + card(222, "Senior Data Analyst", "Contoso") + "<li>an advert</li>"
    found = discover.parse_linkedin_search(page)
    assert [f["id"] for f in found] == ["li-111", "li-222"]
    assert found[0] == {"id": "li-111", "title": "Data Scientist", "company": "Northwind", "location": "Luxembourg, Luxembourg",
                        "link": "https://www.linkedin.com/jobs/view/111/", "posted": "2026-11-05", "source": "LinkedIn"}
    asked = []
    out = discover.search({"roles": ["Data Scientist", "Data Analyst"], "where": ["Luxembourg"], "levels": ["intern", "junior"]},
                          fetch=lambda url: asked.append(url) or page, sleep=lambda s: None, sources=["linkedin"])
    assert len(out) == 2 and len(asked) == 9, "the same job under several searches counts once"
    assert "keywords=Data+Scientist" in asked[0] and "location=Luxembourg" in asked[0] and "f_TPR=r2592000" in asked[0]
    assert [u.split("keywords=")[1].split("&")[0] for u in asked] == [
        "Data+Scientist", "Data+Analyst", "AI+Engineer", "Machine+Learning", "Business+Intelligence", "Analyste+de+donn%C3%A9es",
        "Data+internship", "stage+Data", "junior+Data"]


def test_internships_are_also_searched_by_subject():
    prof = {"roles": ["Data Scientist", "Data Analyst", "Machine Learning Engineer"], "levels": ["intern"]}
    assert discover.queries(prof) == [("Data Scientist", False), ("Data Analyst", False), ("Machine Learning Engineer", False),
                                      ("AI Engineer", True), ("Business Intelligence", True), ("Analyste de données", True),
                                      ("MLOps Engineer", True), ("Data internship", True), ("stage Data", True),
                                      ("Machine Learning internship", True), ("stage Machine Learning", True)]
    assert discover.queries({"roles": ["Nurse"], "levels": ["mid"]}) == [("Nurse", False)]
    page = card(1, "Internship OCC - Data Analysis", "Luxair") + card(2, "Banking Intern", "Contoso") + card(3, "Business Intelligence Intern", "Fabrikam")
    out = discover.search({**prof, "roles": ["Data Analyst"], "where": ["Luxembourg"]}, sources=["linkedin"], sleep=lambda s: None,
                          fetch=lambda url: page if "internship" in url else "")
    assert [f["title"] for f in out] == ["Internship OCC - Data Analysis", "Business Intelligence Intern"], "an internship in another field is left out"
    assert out[0]["query"] == "Data internship"


def test_search_says_so_when_nothing_answers():
    asked = []

    def down(url):
        asked.append(url)
        raise RuntimeError("offline")
    try:
        discover.search({"roles": ["Data Scientist"], "where": ["Luxembourg"]}, fetch=down, post=lambda url, body: down(url),
                        sleep=lambda s: None)
    except RuntimeError as e:
        assert "did not answer" in str(e)
    else:
        raise AssertionError("expected an error")
    assert sum("jobs.lu" in u for u in asked) == 2, "a site that failed twice running is not asked a third time"
    asked.clear()
    discover.search({"roles": ["Data Scientist"], "where": ["Luxembourg"]}, sleep=lambda s: None, sources=["silicon"],
                    fetch=lambda url, timeout: asked.append((url, timeout)) or "")
    assert len(asked) == 1 and "q=Data+Scientist" in asked[0][0], "a slow site is asked for your own job titles only"
    assert asked[0][1] == 75, "and given the time it needs"


def test_linkedin_is_read_until_a_page_has_little_of_what_you_asked_for():
    asked, naps = [], []

    def fetch(url):
        asked.append(url)
        start = int(url.split("start=")[1])
        names = ["Data Analyst"] * 10 if start == 0 else ["Data Analyst"] * 2 + ["Accountant"] * 8
        return "".join(card(start + i, f"{name} {start + i}", f"Co {start + i}") for i, name in enumerate(names))
    out = discover.search({"roles": ["Data Analyst"], "where": ["Luxembourg"], "border": True}, fetch=fetch, sleep=naps.append,
                          sources=["linkedin"], days=7)
    home = [u for u in asked if "keywords=Data+Analyst&location=Luxembourg&" in u]
    assert [u.split("start=")[1] for u in home] == ["0", "10"], "the second page had two analysts in ten: the rest is not worth asking for"
    assert all("f_TPR=r604800" in u and "f_E" not in u for u in asked), "the last week; the level filter does nothing there"
    assert sum("location=Trier%2C+Germany" in u for u in asked) == 1, "a town abroad goes with its country, one page"
    assert len(out) == 20 and set(naps) == {3.0}


def test_eures_is_read_to_the_end_of_the_month_for_your_own_titles():
    pages = []

    def post(url, body):
        pages.append((body["keywords"][0]["keyword"], body["page"]))
        if body["page"] == 3:
            raise RuntimeError("busy")
        return json.dumps({"numberRecords": 180, "jvs": [{"id": f"e{len(pages)}", "title": "Data Scientist", "employer": {"name": f"Co {len(pages)}"}}]})
    out = discover.search({"roles": ["Data Scientist"], "where": ["Luxembourg"]}, post=post, sleep=lambda s: None, sources=["eures"])
    assert pages == [("Data Scientist", 1), ("Data Scientist", 2), ("Data Scientist", 3), ("AI Engineer", 1), ("Machine Learning", 1)]
    assert len(out) == 4, "a later page that fails only means fewer results"


def test_a_site_that_hangs_is_not_waited_for():
    import threading
    free, report = threading.Event(), {}
    out = discover.search({"roles": ["Data Scientist"], "where": ["Luxembourg"]}, fetch=lambda url: free.wait(20) and "",
                          post=lambda url, body: json.dumps(EURES), sleep=lambda s: None, sources=["jobs_lu", "eures"], report=report, limit=0.5)
    free.set()
    assert [f["source"] for f in out] == ["EURES"] and report["jobs.lu"] == {"found": 0, "ok": False} and report["EURES"]["ok"]


def test_the_whole_month_is_searched_once_a_week_and_when_the_profile_changes(tmp_path):
    asked = []
    c = signed_in(create_app(tmp_path / "a.db", fetch=lambda url, *a: asked.append(url) or "", post=lambda url, body: "{}", wiki_get=None,
                             geo_get=None, env={}))

    def period(roles):
        asked.clear()
        c.put("/api/settings", json={"profile": {"roles": roles, "where": "Luxembourg"}})
        c.post("/api/finds/search")
        return {int(u.split("f_TPR=r")[1].split("&")[0]) // 86400 for u in asked if "f_TPR" in u}
    assert period("Data Scientist") == {30} and period("Data Scientist") == {7}, "everything older than a week was seen last time"
    assert period("Data Analyst") == {30}, "a new job title has a month to catch up on"


JOBS_LU = """<article class="job-list-item" id="job-id-501"><span class="date"> 1 Day Ago </span>
  <h2><a class="job-title" href="https://en.jobs.lu/ApplyForJob.aspx?Id=501">Data Scientist (m/f/d)</a></h2>
  <h3><a class="recruiter-name" href="/northwind/">Northwind S.A. </a></h3><span class="location">Esch-sur-Alzette, Luxembourg</span></article>
  <article class="job-list-item" id="job-id-502"><span class="date">09 Nov</span>
  <h2><a class="job-title" href="https://en.jobs.lu/ApplyForJob.aspx?Id=502">KYC Analyst</a></h2>
  <h3><a class="recruiter-name" href="/c/">Contoso</a></h3><span class="location">Luxembourg</span></article>"""
EURES = {"jvs": [
    {"id": "ODQz/MSA5", "title": "Analyste de données (H/F)", "description": "Vous analysez les données de la banque. " * 20,
     "creationDate": 1794182400000, "employer": {"name": "Non renseigné"}},
    {"id": "abc", "title": "Data Scientist (H/F)", "description": "x", "creationDate": None, "employer": {"name": "NORTHWIND (Luxembourg) SA"}},
    {"id": "def", "title": "Chef de chantier", "description": "", "employer": {"name": "Bati"}}]}


def test_each_site_is_read_its_own_way():
    today = date(2026, 11, 11)
    a, b = discover.parse_jobs_lu(JOBS_LU, today)
    assert a == {"id": "jl-501", "title": "Data Scientist (m/f/d)", "company": "Northwind S.A.", "location": "Esch-sur-Alzette, Luxembourg",
                 "link": "https://en.jobs.lu/ApplyForJob.aspx?Id=501", "posted": "2026-11-10", "source": "jobs.lu", "text": ""}
    assert b["posted"] == "2026-11-09"
    e = discover.parse_eures(EURES, "Luxembourg")
    assert e[0]["id"] == "eu-ODQzMSA5" and e[0]["company"] == "" and "ODQz%2FMSA5" in e[0]["link"] and len(e[0]["text"]) > 400
    efc = discover.parse_efc({"data": [{"jobId": "7", "title": "Data Analyst", "companyName": "Fabrikam", "detailsPageUrl": "/jobs-x.id7",
                                        "jobLocation": {"displayName": "Luxembourg"}, "postedDate": "2026-11-03T04:21:00Z",
                                        "description": "<p>Build reports.</p><ul><li>Clean data</li></ul>"}]})[0]
    assert efc["link"] == "https://www.efinancialcareers.com/jobs-x.id7" and efc["posted"] == "2026-11-03" and "Build reports.\n" in efc["text"]
    amz = discover.parse_amazon({"jobs": [{"id_icims": "9", "title": "Data Scientist", "job_path": "/en/jobs/9/ds", "posted_date": "October 19, 2026",
                                           "normalized_location": "Luxembourg, LUX", "description": "Forecast demand.",
                                           "basic_qualifications": "- Master's degree<br/>- 2+ years of experience"}]})[0]
    assert amz["company"] == "Amazon" and amz["posted"] == "2026-10-19" and "Basic qualifications\n- Master's degree\n" in amz["text"]
    page = """<script id="__NEXT_DATA__" type="application/json">{"props": {"pageProps": {"dehydratedState": {"queries": [
        {"state": {"data": {"offers": [{"offer": {"id": "6ae3", "title": {"fr": "Analyste de données (m/f)"}, "visible_online": "2026-11-11T00:00:00"},
                                        "company": {"name": "CSSF"}}]}}},
        {"state": {"data": {"offer": {"job": {"description": {"en": "<h2>Mission</h2><ul><li>Prepare dashboards</li></ul>"}}}}}}]}}}}</script>"""
    assert discover.parse_jobfinder(page)[0]["link"] == "https://www.jobfinder.lu/en/jobs/6ae3"
    assert discover.jobfinder_text(page) == "Mission\n• Prepare dashboards"
    ict = discover.parse_ictjob("""<li class="search-item"><a class="job-title" href="https://www.ictjob.lu/en/job/keyteo-data-analyst/1-21 ">
        <h2>Data Analyst</h2></a><span class="job-company"> Keyteo</span><span class="job-date">23/12</span></li>""", today)[0]
    assert ict["id"] == "ict-1-21" and ict["company"] == "Keyteo" and ict["posted"] == "2025-12-23", "a date still to come was last year"
    jobs = json.dumps({"jobs": [{"id": "64455", "source_title": "Data Analyst  (F/H)", "enrich_company_name": "Fabrikam", "enrich_geo_city": "Kapellen",
                                 "system_date_found": "2026-11-04T16:01:38Z"}, {"id": "", "source_title": "No number"}]}, separators=(",", ":"))
    flight = "".join(f"<script>self.__next_f.push([1,{json.dumps(part)}])</script>" for part in ('3:["$","div",null,{"q":"x",', jobs[1:-1] + "}]"))
    assert discover.parse_talent(flight) == [{"id": "tal-64455", "title": "Data Analyst (F/H)", "company": "Fabrikam", "location": "Kapellen, Luxembourg",
                                              "link": "https://lu.talent.com/view?id=64455", "posted": "2026-11-04", "source": "Talent.com", "text": ""}]
    assert discover.parse_talent("<html>no data</html>") == []


def test_one_job_on_three_sites_counts_once_and_only_what_was_asked_stays():
    prof = {"roles": ["Data Scientist", "Data Analyst"], "where": ["Luxembourg"], "levels": ["junior"]}
    assert discover.relevant("Analyste de données (H/F)", prof) and discover.relevant("Machine Learning Researcher", prof)
    assert not discover.relevant("KYC Analyst", prof) and not discover.relevant("Database Administrator", prof)
    assert discover.relevant("Infirmier de nuit", {"roles": ["Nurse"]}) and not discover.relevant("Data Analyst", {"roles": ["Nurse"]})
    assert discover.clean_title("Data Scientist (m/f/d)") == "Data Scientist" and discover.clean_title("Analyste (H/F) - CDI") == "Analyste - CDI"
    seen = discover.Seen([("Banque Internationale à Luxembourg BIL", "MIS Data Analyst (m/f)")])
    assert seen.has("Banque Internationale a Luxembourg SA", "MIS Data Analyst") and not seen.has("Contoso", "MIS Data Analyst")
    assert not seen.has("", "MIS Data Analyst"), "without a company name nobody can tell"
    assert discover.country_of("Esch-sur-Alzette") == "lu" and discover.country_of("Trier") == "de" and discover.country_of("Mars") == ""

    def fetch(url):
        if "seeMoreJobPostings" in url:
            return card(111, "Data Scientist", "Northwind")
        if "jobs.lu" in url:
            return JOBS_LU
        raise RuntimeError("down")
    report = {}
    out = discover.search(prof, fetch=fetch, post=lambda url, body: json.dumps(EURES), sleep=lambda s: None, report=report)
    assert [(f["source"], f["title"]) for f in out] == [("LinkedIn", "Data Scientist"), ("EURES", "Analyste de données")]
    assert report["LinkedIn"] == {"found": 1, "ok": True} and report["jobs.lu"] == {"found": 0, "ok": True}, "its one job was on LinkedIn already"
    assert report["ICTjob.lu"] == {"found": 0, "ok": False} and report["EURES"]["found"] == 1

    far = {}
    discover.search({**prof, "where": ["Lisbon"]}, fetch=fetch, post=lambda url, body: "{}", sleep=lambda s: None, report=far)
    assert list(far) == ["LinkedIn"], "the Luxembourg sites are not asked about Lisbon"


def test_hours_are_read_only_when_the_posting_is_clear():
    from shortlist.extract import hours_text
    assert hours_text("A full-time position in Luxembourg") == "Full time" and hours_text("Teilzeit, 20 Stunden") == "Part time"
    assert hours_text("Full time or part time") == "" and hours_text("") == ""


def test_find_jobs_look_at_one_save_it_skip_another(tmp_path):
    day = (date.today() - timedelta(days=5)).isoformat()  # an old posting would not count as new
    search_page = (card(111, "Data Scientist", "Northwind", day=day) + card(222, "Senior Data Analyst", "Contoso", day=day)
                   + card(333, "Data Analyst", "Fabrikam", day=day))
    job_page = f"""<div class="topcard__org-name-link">Northwind</div><h1 class="top-card-layout__title">Data Scientist</h1>
        <span class="topcard__flavor--bullet">Luxembourg</span><div class="show-more-less-html__markup">{POSTING.replace(chr(10), "<br>")}</div>"""
    fetch = lambda url: search_page if "seeMoreJobPostings" in url else job_page
    eures = {"jvs": [{"id": "e1", "title": "Data Scientist (H/F)", "description": POSTING, "employer": {"name": "Tailspin"}},
                     {"id": "e2", "title": "Data Analyst (m/f)", "description": POSTING, "employer": {"name": "FABRIKAM S.A."}}]}
    a = create_app(tmp_path / "a.db", fetch=fetch, post=lambda url, body: json.dumps(eures), wiki_get=None, geo_get=None, env={})
    c = signed_in(a)
    assert c.post("/api/finds/search").status_code == 422, "it needs to know what to look for"
    c.post("/api/cv", files={"file": ("cv.txt", CV.encode(), "text/plain")})
    st = c.put("/api/settings", json={"profile": {"roles": "Data Scientist, Data Analyst", "levels": ["junior"], "where": "Luxembourg", "years": "0"}}).json()
    assert st["profile"]["roles"] == ["Data Scientist", "Data Analyst"] and st["profile"]["degrees"][0].startswith("MSc Applied Data Science")

    r = c.post("/api/finds/search").json()
    assert r["added"] == 3 and sorted(f["id"] for f in r["items"]) == ["eu-e1", "li-111", "li-333"], "no senior job, Fabrikam once"
    assert r["sources"]["LinkedIn"] == {"found": 3, "ok": True} and r["sources"]["EURES"]["found"] == 1 and not r["sources"]["jobs.lu"]["found"]
    whole = next(f for f in r["items"] if f["id"] == "eu-e1")
    assert whole["read"] and whole["source"] == "EURES" and whole["facts"]["years"] == 2, "EURES sends the posting with the result"
    assert c.post("/api/finds/eu-e1/skip").json() == {"id": "eu-e1", "gone": []}
    assert c.get("/api/status").json()["finds"]["new"] == 2
    r["items"] = [f for f in r["items"] if f["id"] != "eu-e1"]
    assert c.post("/api/finds/search").json()["added"] == 0, "the same jobs are not found twice"

    guess = r["items"][0]
    assert not guess["read"] and guess["score"] is not None
    full = c.post("/api/finds/li-111/read").json()
    assert full["read"] and full["facts"]["years"] == 2 and full["facts"]["degree"]["level"] == "master"
    assert {"type", "hours", "salary"} <= set(full) and full["type"], "what the filter on Find needs"
    assert full["facts"]["tasks"][0].startswith("Build forecasting models")
    assert {p["key"] for p in full["reasons"]} >= {"field", "level", "experience", "degree"}

    job = c.post("/api/finds/li-111/save").json()
    assert job["company"] == "Northwind" and job["hasText"] and job["facts"]["mix"], "the posting comes along, no second download"
    assert c.post("/api/finds/li-333/skip").json()["id"] == "li-333"
    assert c.get("/api/finds").json()["items"] == []
    assert c.post("/api/finds/search").json()["added"] == 0, "saved and skipped jobs do not come back"
    assert c.post("/api/finds/li-999/read").status_code == 404

    # Listings from a site the app cannot read itself are handed in, and go through the same door as a search.
    handed = [{"title": "Data Scientist", "company": "Northwind", "link": "https://to.indeed.com/aa1"},
              {"title": "Senior Data Scientist", "company": "Adatum", "link": "https://to.indeed.com/aa2"},
              {"title": "Data Science Intern (m/f)", "company": "Adatum", "location": "Luxembourg", "link": "https://to.indeed.com/aa3",
               "posted": "November 19, 2026", "text": POSTING}]
    r = c.post("/api/finds/import", json={"items": handed}).json()
    assert r["added"] == 1 and r["found"] == 3, "not the job you saved, not the senior one"
    got = r["items"][0]
    assert (got["id"], got["source"], got["posted"], got["read"]) == ("indeed-aa3", "Indeed", "2026-11-19", True)
    assert c.post("/api/finds/import", json={"items": handed}).json()["added"] == 0
    assert c.post("/api/finds/import", json={"items": [{"title": "No link"}]}).status_code == 422
    c.post("/api/finds/indeed-aa3/skip")

    # The app searches by itself. A job that fits is on your phone once, or in the morning summary when no phone got it.
    sent = []
    phones = [0]

    def notify(title, body, **kw):
        sent.append((title, body, kw.get("url"), kw.get("kind")))
        return phones[0]
    a.state.pusher.notify = notify
    assert a.state.find() is None, "it searched a moment ago"
    c.put("/api/settings", json={"profile": {"roles": "Data Scientist", "levels": ["junior"], "where": "Luxembourg", "years": "2"}})
    eures["jvs"].append({"id": "e9", "title": "Data Scientist", "description": POSTING, "employer": {"name": "Wingtip"}})
    good = a.state.find(every_hours=0, pause=0)
    assert [f["id"] for f in good] == ["eu-e9"]
    assert a.state.find(every_hours=0, pause=0) == []
    parts = a.state.daily(date.today().isoformat())
    assert parts[-1].startswith("1 new job that fits you: Data Scientist at Wingtip") and sent[-1][2] == "/#/find" and len(sent) == 1
    assert a.state.tell_finds() == 0, "no phone took it, so it is not marked as told"
    phones[0] = 1
    assert a.state.tell_finds() == 1 and sent[-1][3] == "find" and sent[-1][1].startswith("Data Scientist at Wingtip")
    n = len(sent)
    assert a.state.tell_finds() == 0 and len(sent) == n, "the same job is told once"
    assert not a.state.daily((date.today() + timedelta(days=1)).isoformat()), "and not again in the morning"

    # Feedback: a reason for skipping moves jobs like it down, a hidden company stays away, a wrong level can be corrected.
    eures["jvs"] += [{"id": "f1", "title": "Data Scientist", "description": POSTING, "employer": {"name": "Proseware"}},
                     {"id": "f2", "title": "Data Scientist", "description": POSTING.replace("forecasting", "pricing"), "employer": {"name": "Litware"}}]
    a.state.find(every_hours=0, pause=0)
    assert a.state.tell_finds() == 2 and sent[-1][0] == "2 new jobs that fit", "found together, one notification"
    before = {f["id"]: f for f in c.get("/api/finds").json()["items"]}
    assert before["eu-f1"]["rank"] == before["eu-f1"]["score"] and before["eu-f1"]["moved"] == [] and before["eu-f1"]["level"] and "have" in before["eu-f1"]
    assert c.post("/api/finds/eu-e9/skip", json={}).json()["gone"] == []
    c.post("/api/finds/eu-e9/skip", json={"why": "field"})
    after = {f["id"]: f for f in c.get("/api/finds").json()["items"]}
    assert after["eu-f1"]["rank"] == after["eu-f1"]["score"] - 6 and "wrong field" in after["eu-f1"]["moved"][0]
    assert c.get("/api/finds/match?q=PRICING litware").json()["ids"] == ["eu-f2"] and c.get("/api/finds/match?q=").json()["ids"] == []
    fixed = c.post("/api/finds/eu-f1/level", json={"level": "senior"}).json()
    assert fixed["level"] == "senior" and fixed["score"] < before["eu-f1"]["score"]
    assert c.post("/api/finds/eu-f1/level", json={"level": "boss"}).status_code == 422
    assert c.post("/api/finds/eu-f2/skip", json={"why": "company"}).json()["gone"] == []
    r = c.get("/api/finds").json()
    assert r["hidden"] == ["Litware"] and "eu-f2" not in [f["id"] for f in r["items"]]
    eures["jvs"].append({"id": "f3", "title": "Data Scientist II", "description": POSTING, "employer": {"name": "Litware S.A."}})
    a.state.find(every_hours=0, pause=0)
    assert "eu-f3" not in [f["id"] for f in c.get("/api/finds").json()["items"]], "a hidden company does not come back"
    assert c.post("/api/finds/hidden", json={"company": "Litware", "hide": False}).json()["hidden"] == []
    assert c.get("/api/market").json()["answers"] == []


def test_a_job_page_says_what_the_job_is(tmp_path):
    a = create_app(tmp_path / "a.db", fetch=lambda url: "", wiki_get=None, geo_get=None, env={})
    c = signed_in(a)
    c.post("/api/cv", files={"file": ("cv.txt", CV.encode(), "text/plain")})
    job = c.post("/api/jobs/add", json={"text": "Data Scientist at Northwind, Luxembourg\n" + POSTING}).json()["results"][0]["job"]
    f = job["facts"]
    assert f["years"] == 2 and f["yearsQuote"].startswith("At least 2 years") and len(f["tasks"]) == 3
    assert f["degreeFit"]["tone"] == "ok" and f["myDegrees"][0] == "MSc Applied Data Science (in progress)"
    notes = {p["key"]: p["note"] for p in job["reasons"]}
    assert notes["experience"] == "Asks for 2 years of experience. You have under 1 year."
    assert "skills it names" in notes["cv"]
    helper_view = c.get(f"/api/jobs/{job['id']}").json()
    assert helper_view["facts"]["tasks"] == f["tasks"]


def test_xing_and_hellowork_cards_are_read():
    today = date(2026, 11, 21)
    x = discover.parse_xing("""<article data-testid="job-search-result"><a aria-label="AI Solution Engineer (w/m/d)" href="https://de.moovijob.com/x/ai?utm=1"></a>
        <p>Externes Job-Angebot</p><h2>AI Solution Engineer (w/m/d)</h2><p>DekaBank</p><p>Niederanven</p><p>Vor 7 Tagen</p></article>
        <article data-testid="job-search-result"><a aria-label="Data Analyst" href="/jobs/trier-data-analyst-158896874"></a>
        <h2>Data Analyst</h2><p>Contoso</p></article>""", today)
    assert (x[0]["title"], x[0]["company"], x[0]["location"]) == ("AI Solution Engineer (w/m/d)", "DekaBank", "Niederanven")
    assert (x[0]["posted"], x[0]["source"]) == ("2026-11-14", "XING")
    assert x[0]["link"] == "https://de.moovijob.com/x/ai?utm=1" and x[0]["id"].startswith("xing-")
    assert (x[1]["id"], x[1]["link"], x[1]["location"]) == ("xing-158896874", "https://www.xing.com/jobs/trier-data-analyst-158896874", "")
    assert discover._days_ago(["Full-time", "4 days ago"], today) == "2026-11-17" and discover._days_ago(["Yesterday"], today) == "2026-11-20"
    h = discover.parse_hellowork("""<li data-id-storage-item-id="85091539"><input name="title" value="Data Scientist H/F">
        <input name="company" value="WORKPLACE">
        <p>Data Scientist H/F</p><p>WORKPLACE</p><p>Luxembourg</p><p>CDI</p><p>il y a 2 semaines</p></li><li data-id-storage-item-id="1"></li>""", today)
    assert h == [{"id": "hw-85091539", "title": "Data Scientist H/F", "company": "WORKPLACE", "location": "Luxembourg",
                  "link": "https://www.hellowork.com/fr-fr/emplois/85091539.html", "posted": "2026-11-07", "source": "HelloWork", "text": ""}]


def test_the_other_names_of_a_job_are_found_too():
    prof = {"roles": ["Data Scientist", "Machine Learning Engineer"], "levels": ["junior"]}
    for title in ("Ingénieur IA générative (LLM) Junior (H/F)", "GenAI Developer", "AI Engineer", "Datenanalyst (m/w/d)"):
        assert discover.relevant(title, {**prof, "roles": prof["roles"] + ["Data Analyst"]}), title
    assert not discover.relevant("AI Sales Executive", prof) and not discover.relevant("Ingénieur IA", {"roles": ["Nurse"]})
    assert not discover.relevant("Data Protection Analyst", {"roles": ["Data Analyst"]}), "an analyst of the law about data"
    assert discover.clean_title("Data Scientist (m/f/d) (réf. E26000850)") == "Data Scientist"


def test_a_posting_is_read_without_the_jobs_next_to_it():
    page = """<html><body><h1>Data Analyst</h1><div><p>You build reports in SQL and Power BI for the finance team.</p></div>
        <aside><article class="JobCard_card__TSiPB"><h2 class="JobCard_title__X32Qk">Senior Data Engineer</h2>
        <p>We are looking for a Senior Data Engineer with 8 years of experience.</p></article></aside></body></html>"""
    text = discover.read({"source": "Talent.com", "link": "https://lu.talent.com/view?id=1"}, fetch=lambda url: page)
    assert "Power BI" in text and "Senior" not in text


def test_towns_across_the_border_are_asked_only_when_wanted():
    page, asked = card(1, "Data Scientist", "Northwind"), []
    prof = {"roles": ["Data Scientist"], "where": ["Luxembourg"], "levels": []}

    def places(p):
        asked.clear()
        discover.search(p, fetch=lambda url: asked.append(url) or page, sleep=lambda s: None, sources=["linkedin"])
        return [u.split("location=")[1].split("&")[0] for u in asked]
    assert set(places(prof)) == {"Luxembourg"}
    assert places({**prof, "border": True}) == ["Luxembourg"] * 3 + ["Trier%2C+Germany", "Saarbr%C3%BCcken%2C+Germany", "Metz%2C+France", "Arlon%2C+Belgium"], \
        "there only the job title itself is searched"
    spots = lambda key, scope: [s["place"] for s in discover._spots(key, scope, ["Luxembourg"], True)]
    assert spots("stepstone", "de") == ["Trier", "Saarbrücken"] and spots("hellowork", "country") == ["Luxembourg", "Metz"]
    assert spots("jobs_lu", "lu") == ["Luxembourg"] and spots("eures", "country") == ["Luxembourg"]
    assert discover._spots("linkedin", "any", ["Berlin"], True) == [{"place": "Berlin", "cc": "de", "country": "Germany"}]


def test_four_more_sites_are_read():
    today = date(2026, 11, 21)
    a = discover.parse_alleyes("""<a data-track-event="offer_click" data-track-name="Data Scientist (m/f/d)" data-track-company="ACD"
        href="/jobs/data-scientist-m-f-d-acd-6f978c"><p>Data Scientist (m/f/d)</p><p>ACD</p><p>Luxembourg</p><p>19/11/2026</p><p>Voir l'offre</p></a>
        <a data-track-event="offer_click" data-track-name="" href="/jobs/x"></a>""")
    assert a == [{"id": "aeom-data-scientist-m-f-d-acd-6f978c", "title": "Data Scientist (m/f/d)", "company": "ACD", "location": "Luxembourg",
                  "link": "https://alleyesonme.jobs/jobs/data-scientist-m-f-d-acd-6f978c", "posted": "2026-11-19", "source": "All Eyes On Me",
                  "text": ""}]
    s = discover.parse_silicon("""<article class="sb-card"><h2><a class="sb-card__link" href="https://www.siliconluxembourg.lu/jobs/?job=7lldDM">
        Junior Machine Learning Engineer</a></h2><p class="sb-card__company">Artec</p><span class="sb-meta">Senningerberg, LU</span>
        <span class="sb-meta">Hybrid</span><span>2 weeks ago</span><p>About the job, in a few words.</p></article><article class="sb-card"></article>""", today)
    assert (s[0]["id"], s[0]["title"], s[0]["company"], s[0]["location"], s[0]["posted"]) == (
        "sil-7lldDM", "Junior Machine Learning Engineer", "Artec", "Senningerberg, LU", "2026-11-07")
    assert len(s) == 1 and s[0]["text"] == "", "the card only has the first lines; the posting is read from its page"
    w = discover.parse_workable({"jobs": [{"id": "33-4b", "title": "Machine Learning Intern", "url": "https://jobs.workable.com/view/7ko/ml",
                                           "company": {"title": "Helical"}, "location": {"city": "Luxembourg", "countryName": "Luxembourg"},
                                           "created": "2026-11-06T16:44:32.144Z", "description": "<p>Build models.</p>",
                                           "requirementsSection": "<ul><li>Python</li></ul>"}, {"title": "no id"}]})
    assert (w[0]["id"], w[0]["company"], w[0]["location"], w[0]["posted"]) == ("wk-33-4b", "Helical", "Luxembourg, Luxembourg", "2026-11-06")
    assert len(w) == 1 and "Build models." in w[0]["text"] and "Python" in w[0]["text"]
    t = discover.parse_stepstone("""<article data-at="job-item" id="job-item-14779507">
        <a data-at="job-item-title" href="/stellenangebote--Data-Analyst--14779507-inline.html?x=1">
        Data Analyst (m/w/d)</a><span data-at="job-item-company-name">Universität Trier</span><span data-at="job-item-location">Trier</span>
        <span data-at="job-item-timeago">vor 9 Stunden</span></article>
        <article data-at="job-item" id="job-item-2"><a data-at="job-item-title" href="/x">Data Analyst</a>
        <span data-at="job-item-location">bundesweit, Home-Office</span></article>""", today)
    assert t == [{"id": "ss-14779507", "title": "Data Analyst (m/w/d)", "company": "Universität Trier", "location": "Trier",
                  "link": "https://www.stepstone.de/stellenangebote--Data-Analyst--14779507-inline.html", "posted": "2026-11-21",
                  "source": "StepStone", "text": ""}], "a job anywhere in Germany is not a job near Trier"
    asked = []
    discover.stepstone("Data Analyst", {"place": "Saarbrücken"}, lambda url: asked.append(url) or "", None, {})
    assert asked == ["https://www.stepstone.de/jobs/data-analyst/in-saarbr%C3%BCcken?radius=30"]


def test_a_posting_that_was_taken_down_leaves_the_list(tmp_path):
    def missing(url):
        raise requests.HTTPError(response=SimpleNamespace(status_code=404))

    def busy(url):
        raise requests.HTTPError(response=SimpleNamespace(status_code=503))
    f = {"link": "https://www.linkedin.com/jobs/view/1000111/"}
    assert discover.gone(f, missing) and not discover.gone(f, busy), "a site that is busy says nothing about the job"
    assert discover.gone(f, lambda url: "<figcaption>No longer accepting applications</figcaption>")
    assert not discover.gone(f, lambda url: "<h1>Data Scientist</h1>") and not discover.gone(f, lambda url: 1 / 0)
    assert not discover.gone(f, lambda url: '<h1>Data Scientist</h1><script>{"gone": "Cette offre n\'est plus disponible"}</script>'), \
        "the words for a closed job, kept in the page's script for when they are needed"

    state = {"down": False}

    def fetch(url):
        if state["down"] and "jobPosting/1000111" in url:
            raise requests.HTTPError(response=SimpleNamespace(status_code=404))
        return card(1000111, "Data Scientist", "Northwind") + card(1000333, "Data Analyst", "Fabrikam") if "seeMoreJobPostings" in url else "<h1>a job</h1>"
    a = create_app(tmp_path / "a.db", fetch=fetch, post=lambda url, body: "{}", wiki_get=None, geo_get=None, env={})
    c = signed_in(a)
    c.put("/api/settings", json={"profile": {"roles": "Data Scientist, Data Analyst", "where": "Luxembourg"}})
    assert c.post("/api/finds/search").json()["added"] == 2
    state["down"] = True
    a.state.find(every_hours=0, pause=0)
    assert len(c.get("/api/finds").json()["items"]) == 2, "found a moment ago: nobody looks again that soon"
    con = sqlite3.connect(tmp_path / "a.db")
    con.execute("UPDATE finds SET found_at = '2026-01-01T00:00:00+00:00'")
    con.commit()
    a.state.find(every_hours=0, pause=0)
    d = c.get("/api/finds").json()
    assert [f["id"] for f in d["items"]] == ["li-1000333"] and d["gone"] == 1
    assert c.post("/api/finds/search").json()["added"] == 0, "and it does not come back as new"


def test_a_job_far_from_the_border_town_it_was_found_for_is_left_out(tmp_path):
    points = {"luxembourg": (49.61, 6.13), "trier": (49.75, 6.64), "mainz": (50.0, 8.27)}

    def geo_get(url, params=None, **kw):
        hit = points.get(params["q"].split(",")[0])
        return SimpleNamespace(json=lambda: [{"lat": hit[0], "lon": hit[1]}] if hit else [])

    def fetch(url):
        if "location=Trier" in url:
            return card(1, "Data Scientist", "Northwind", "Trier") + card(2, "Data Scientist", "Contoso", "Mainz")
        return card(3, "Data Scientist", "Fabrikam", "Luxembourg") if "seeMoreJobPostings" in url else ""
    c = signed_in(create_app(tmp_path / "a.db", fetch=fetch, post=lambda url, body: "{}", wiki_get=None, geo_get=geo_get, env={}))
    c.put("/api/settings", json={"home": "Luxembourg", "profile": {"roles": "Data Scientist", "where": "Luxembourg", "border": True}})
    found = {f["id"]: f["distanceKm"] for f in c.post("/api/finds/search").json()["items"]}
    assert set(found) == {"li-1", "li-3"} and 30 < found["li-1"] < 50
    on_map = c.get("/api/finds/map").json()
    assert on_map["home"] == {"lat": 49.61, "lon": 6.13} and on_map["spots"] == {"li-1": [49.75, 6.64], "li-3": [49.61, 6.13]}
