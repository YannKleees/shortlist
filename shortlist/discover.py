"""Looking for jobs: ask several public job sites for the job titles and places in your profile, and keep what was found.

Every source is asked the way a visitor's browser asks it: a request per job title, a second apart, no account and
no way around a block. A site that answers with a captcha or a login wall is simply not a source (Indeed, Monster and
Moovijob do that). The sources run side by side, so a full search is some 170 requests and takes two to three minutes.
The career pages of the companies you name are read too, through the feed their hiring system publishes (boards.py)."""

import hashlib
import json
import re
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import date, datetime, timedelta
from urllib.parse import quote, urlencode

import requests
from bs4 import BeautifulSoup

from . import db, ingest
from .extract import DOMAIN_RULES, _first
from .score import LU, NL, wanted

LINKEDIN = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search"
EURES = "https://europa.eu/eures/api/jv-searchengine/public/jv-search/search"
EFC = "https://job-search-api.efinancialcareers.com/v1/efc/jobs/search"
MAX_ROLES, MAX_PLACES, MAX_PER_SOURCE, MAX_TOPICS = 4, 2, 40, 2
# LinkedIn hands out ten results at a time, the best match first, so a new job can sit on page five. Pages are read
# until one holds fewer than LINKEDIN_ENOUGH titles you asked for. Past the first LINKEDIN_TRUSTED pages it fills up
# with any analyst or planner, so from there only the titles you asked for are kept.
LINKEDIN_PAGE, LINKEDIN_PAGES, LINKEDIN_ENOUGH, LINKEDIN_TRUSTED = 10, 10, 3, 3
EURES_PAGE, EURES_PAGES = 50, 4
DEEP_DAYS, FRESH_DAYS = 30, 7  # how far back LinkedIn is asked: the whole month once a week, the last week in between
PAUSE = {"linkedin": 3.0}  # seconds between two requests; LinkedIn answers "too many requests" when asked every second
SLOW_TIMEOUT = 75  # Silicon Luxembourg needs up to 45 seconds for one page
LIMIT = 600  # seconds after which a search stops waiting for a site that still has not answered
READY_TEXT = 400  # a description this long that came with the search result counts as the posting itself

# Country code: name, three letter code, capital (latitude, longitude), and the words that mean this country.
COUNTRIES = {
    "lu": ("Luxembourg", "LUX", 49.6117, 6.1319, LU + r"|luxemb|l[ëe]tzebuerg"),
    "de": ("Germany", "DEU", 52.52, 13.405, r"germany|deutschland|allemagne|berlin|munich|m[üu]nchen|frankfurt|hamburg|cologne|k[öo]ln|trier|saarbr"),
    "fr": ("France", "FRA", 48.8566, 2.3522, r"france|frankreich|paris|lyon|metz|thionville|nancy|strasbourg"),
    "be": ("Belgium", "BEL", 50.8503, 4.3517, r"belgi|brussel|bruxelles|arlon|li[eè]ge|antwerp|ghent|\bgent\b"),
    "nl": ("Netherlands", "NLD", 52.3676, 4.9041, r"nederland|pays-bas|holland|" + NL),
    "ch": ("Switzerland", "CHE", 46.948, 7.4474, r"switzerland|schweiz|suisse|z[üu]rich|gen[eè]ve|geneva|basel|\bbern\b|lausanne"),
    "at": ("Austria", "AUT", 48.2082, 16.3738, r"austria|[öo]sterreich|autriche|vienna|wien|graz|linz|salzburg"),
}


def country_of(place):
    """The country code a place name belongs to, or "" when the name says nothing this module knows."""
    return next((cc for cc, c in COUNTRIES.items() if re.search(c[4], place or "", re.I)), "")


# Telling the same job apart from a different one, and a job you asked for from one that only shares a word

_GENDER = re.compile(r"\(?\s*\b[mfhwdxn](?:\s*/\s*[mfhwdxn]){1,2}\b\s*\)?|\(\s*(?:all genders|gn)\s*\)", re.I)
_LEGAL = re.compile(r"\b(?:s\.?\s?[àa]\.?\s?r\.?\s?l|sarl|s\.?a|gmbh|ag|ltd|llc|inc|plc|sas|se|group|groupe|luxembourg|europe|eu)\b\.?", re.I)
_NO_NAME = re.compile(r"non renseign|not specified|not available|confidenti|unknown|^n/?a$|^-*$", re.I)
_REF = re.compile(r"\(\s*r[ée]f\b[^)]*\)", re.I)  # "(réf. E26000850)": the employer's file number, not part of the job's name
_NOT_DATA = re.compile(r"data (?:protection|privacy|entry|cent(?:er|re))|protection des données|datenschutz")  # law, typing, buildings
_DATA_WORD = re.compile(r"\bdata\b|donn[ée]es|daten|\bbi\b|analytics|statisti|quantitat|insight|intelligence", re.I)
# The same job word in French and German, so "Analyste de données" answers a search for "Data Analyst".
OTHER_WORDS = {"data": ["données", "donnees", "daten"], "analyst": ["analyste", "analytiker", "datenanalyst"],
               "scientist": ["scientifique", "datenwissenschaftler"],
               "engineer": ["ingénieur", "ingenieur"], "developer": ["développeur", "developpeur", "entwickler"],
               "consultant": ["berater"], "researcher": ["chercheur", "forscher"], "accountant": ["comptable", "buchhalter"],
               "lawyer": ["juriste", "avocat", "jurist"], "nurse": ["infirmier", "infirmière", "pfleger"],
               "teacher": ["enseignant", "lehrer"], "designer": ["concepteur"], "manager": ["responsable", "gestionnaire", "leiter"]}
# Jobs that go by another name than the one you typed, per field: what else to type into a job site.
RELATED = {"data_science": ["AI Engineer", "Machine Learning"], "ml_engineering": ["AI Engineer", "MLOps Engineer"],
           "analytics": ["Business Intelligence", "Analyste de données"], "data_engineering": ["Analytics Engineer"]}
_AI_WORD = re.compile(r"\b(?:gen)?ai\b|\bllms?\b|artificial intelligence|intelligence artificielle|\bia\b|\bki\b|künstliche intelligenz")
_MAKER = re.compile(r"engineer|developer|scientist|specialist|researcher|ing[ée]nieur|d[ée]veloppeur|entwickler|intern|stag|trainee|graduate")
# The towns a short drive across the border, per country you search in, and which sources can be asked for a town in
# which of those countries. The others only know whole countries, and a whole country is not "near".
BORDER = {"lu": [("Trier", "de"), ("Saarbrücken", "de"), ("Metz", "fr"), ("Arlon", "be")]}
NEAR = {"linkedin": "de fr be", "xing": "de", "hellowork": "fr", "stepstone": "de"}
NEAR_KM = 90  # further from home than this is not "just across the border", whatever the site that was asked calls near
SLOW = {"silicon"}  # takes most of a minute per answer, so it is asked for your own job titles and nothing more


def clean_title(title):
    """A job title without the "(m/f/d)" kind of mark, which every site writes its own way."""
    t = " ".join(_REF.sub(" ", _GENDER.sub(" ", (title or "").replace("⁠", ""))).split())
    return t.strip(" -–|,/") or " ".join((title or "").split())


def _fold(s):
    """Lower case and without accents, so "à Luxembourg" and "a Luxembourg" are one spelling."""
    return "".join(c for c in unicodedata.normalize("NFKD", (s or "").lower()) if not unicodedata.combining(c))


def same_key(company, title):
    """Company and title boiled down to what two sites would agree on. None when the company is not named."""
    co = re.sub(r"[^a-z0-9]", "", _LEGAL.sub(" ", re.sub(r"\([^)]*\)", " ", _fold(company))))
    ti = re.sub(r"[^a-z0-9]", "", _fold(clean_title(title)))
    return (co, ti) if co and ti else None


def same_company(a, b):
    """Could these two names be one employer? Yes when one is not given, or when one name holds the other."""
    x, y = (re.sub(r"[^a-z0-9]", "", _LEGAL.sub(" ", re.sub(r"\([^)]*\)", " ", _fold(c)))) for c in (a, b))
    return not x or not y or x in y or y in x


class Seen:
    """The jobs met so far. The same title at the same company is the same job, and "CSSF - Commission de Surveillance
    du Secteur Financier" is the same company as "Commission de Surveillance du Secteur Financier"."""

    def __init__(self, pairs=()):
        self.by_title = {}
        for company, title in pairs:
            self.add(company, title)

    def add(self, company, title):
        if key := same_key(company, title):
            self.by_title.setdefault(key[1], []).append(key[0])

    def has(self, company, title):
        key = same_key(company, title)
        return bool(key) and any(c in key[0] or key[0] in c for c in self.by_title.get(key[1], []))


def relevant(title, profile):
    """Is this title one of the jobs the profile asks for? Used for the sites whose own search matches any one word."""
    w, t = wanted(profile), (title or "").lower()
    if w["domains"] and _NOT_DATA.search(t):  # only when it is a data job you want: somebody else may look for exactly these
        return False
    field = _first(DOMAIN_RULES, t)
    if field in w["domains"] and (field != "analytics" or _DATA_WORD.search(t)):
        return True  # "KYC Analyst" is an analyst too, but not the kind somebody looking for data jobs means
    if w["domains"] & {"data_science", "ml_engineering"} and _AI_WORD.search(t) and _MAKER.search(t):
        return True  # "Ingénieur IA", "GenAI Developer": the same work under a newer name
    words = re.findall(r"[a-zà-ÿ]+", t)

    def has(word):  # the first six letters, so "Data Analysis" and "Data Science" answer "Data Analyst" and "Data Scientist"
        return any(x == v if len(v) <= 4 else x.startswith(v[:6]) for v in [word, *OTHER_WORDS.get(word, [])] for x in words)
    return any(role and all(has(x) for x in role) for role in w["titles"])


def queries(profile):
    """What is typed into each site: [(words, wide)]. Your job titles come first, then the other names the same work
    goes by ("AI Engineer" next to "Machine Learning Engineer"). For internships and junior roles the subject of each
    title follows with the word sites use for that level ("data internship", "stage data"), because those jobs are
    often named after a team and not after a job title. `wide` marks all but your own titles: what they bring back is
    checked against your titles on every site."""
    roles = [r.strip() for r in profile.get("roles") or [] if r.strip()][:MAX_ROLES]
    topics = []
    for r in roles:
        t = " ".join(r.split()[:-1]) or r
        if t.lower() not in [x.lower() for x in topics]:
            topics.append(t)
    levels, out = profile.get("levels") or [], [(r, False) for r in roles]
    for field in dict.fromkeys(_first(DOMAIN_RULES, r.lower()) for r in roles):
        for name in RELATED.get(field, []):
            if not any(name.lower() in q.lower() for q, _ in out):
                out.append((name, True))
    for t in topics[:MAX_TOPICS]:
        out += [(f"{t} internship", True), (f"stage {t}", True)] if "intern" in levels else []
        out += [(f"junior {t}", True)] if "junior" in levels else []
    return out


MONTHS = {m: i for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split(), 1)}


def _day(value, today=None):
    """The day a listing was posted as YYYY-MM-DD, from whatever the site wrote: "09 Nov", "1 Day Ago", "23/09", a timestamp."""
    today, s = today or date.today(), " ".join(str(value or "").split()).lower()

    def near(day, month):  # a date without a year is the latest one that is not in the future
        try:
            d = date(today.year, month, day)
            return (d if d <= today + timedelta(days=2) else date(today.year - 1, month, day)).isoformat()
        except ValueError:
            return ""
    if not s:
        return ""
    if re.match(r"\d{4}-\d{2}-\d{2}", s):
        return s[:10]
    if re.fullmatch(r"\d{12,14}", s):
        return datetime.fromtimestamp(int(s) / 1000).date().isoformat()
    if re.search(r"today|hour|minute|just now", s):
        return today.isoformat()
    if "yesterday" in s:
        return (today - timedelta(days=1)).isoformat()
    if m := re.match(r"(\d+)\s+(day|week|month)s?\s+ago", s):
        return (today - timedelta(days=int(m[1]) * {"day": 1, "week": 7, "month": 30}[m[2]])).isoformat()
    if m := re.fullmatch(r"(\d{2})/(\d{2})/(\d{4})", s):
        return f"{m[3]}-{m[2]}-{m[1]}"
    if m := re.match(r"(\d{1,2})[/.](\d{1,2})$", s):
        return near(int(m[1]), int(m[2]))
    if (m := re.match(r"(\d{1,2})\s+([a-z]{3})", s)) and m[2] in MONTHS:
        return near(int(m[1]), MONTHS[m[2]])
    if (m := re.match(r"([a-z]{3})[a-z]*\s+(\d{1,2}),\s*(\d{4})", s)) and m[1] in MONTHS:
        return f"{m[3]}-{MONTHS[m[1]]:02d}-{int(m[2]):02d}"
    return ""


def _text(node, sel):
    hit = node.select_one(sel)
    return " ".join(hit.get_text(" ").replace("⁠", "").split()) if hit else ""


def _plain(html):
    """Text of a description that came as HTML, with its headings and bullets on their own lines."""
    return ingest.text_lines(BeautifulSoup(html, "html.parser")) if "<" in (html or "") else (html or "").strip()


def _find(prefix, num, title, company, location, link, posted, source, text=""):
    return {"id": f"{prefix}-{re.sub(r'[^A-Za-z0-9_-]', '', str(num))}", "title": title, "company": company, "location": location,
            "link": link, "posted": posted, "source": source, "text": text}


# The sources. Each one takes a job title, a spot ({"place", "cc", "country"}) and the two ways to ask (get, post).

def parse_linkedin_search(html):
    """The result cards of one LinkedIn search page as [{"id", "title", "company", "location", "link", "posted", "source"}]."""
    out = []
    for card in BeautifulSoup(html or "", "html.parser").select("li"):
        a = card.select_one("a.base-card__full-link, a[href*='/jobs/view/']")
        m = re.search(r"-(\d{6,})(?:\?|$)|/jobs/view/(\d{6,})", a.get("href", "") if a else "")
        urn = card.select_one("[data-entity-urn]")
        num = (m and (m.group(1) or m.group(2))) or (urn and urn["data-entity-urn"].rsplit(":", 1)[-1])
        title = _text(card, ".base-search-card__title")
        if not num or not title:
            continue
        when = card.select_one("time")
        out.append({"id": f"li-{num}", "title": title, "company": _text(card, ".base-search-card__subtitle"),
                    "location": _text(card, ".job-search-card__location"), "link": f"https://www.linkedin.com/jobs/view/{num}/",
                    "posted": when.get("datetime", "") if when else "", "source": "LinkedIn"})
    return out


def linkedin_url(query, where, start=0, days=DEEP_DAYS):
    # No level filter: the public search ignores it, and the sort order too. It only honours the period.
    return f"{LINKEDIN}?{urlencode({'keywords': query, 'location': where, 'f_TPR': f'r{days * 86400}', 'start': start})}"


def linkedin(role, spot, get, post, profile):
    # A bare town name is guessed wrong ("Trier" lands in North Dakota), so a town abroad is asked with its country.
    where, out = f"{spot['place']}, {spot['country']}" if spot.get("near") else spot["place"], []
    for page in range(LINKEDIN_PAGES if spot.get("own") else 1):  # only your own titles at home get more than one page
        try:
            got = parse_linkedin_search(get(linkedin_url(role, where, page * LINKEDIN_PAGE, spot.get("days") or DEEP_DAYS)))
        except Exception:
            if not page:
                raise
            break  # the first page came through; a later one that fails only means fewer results
        fits = [f for f in got if relevant(f["title"], profile)]
        out += got if page < LINKEDIN_TRUSTED else fits
        if len(got) < LINKEDIN_PAGE or len(fits) < LINKEDIN_ENOUGH:
            break
    return out


def parse_eures(data, country=""):
    out = []
    for j in (data or {}).get("jvs") or []:
        if not j.get("id") or not j.get("title"):
            continue
        employer = " ".join(((j.get("employer") or {}).get("name") or "").split())
        out.append(_find("eu", j["id"], j["title"], "" if _NO_NAME.search(employer) else employer, country,
                         f"https://europa.eu/eures/portal/jv-se/jv-details/{quote(str(j['id']), safe='')}?lang=en",
                         _day(j.get("creationDate")), "EURES", _plain(j.get("description") or "")))
    return out


def eures(role, spot, get, post, profile):
    """The European job portal, which carries the vacancies of the national employment agencies (ADEM for Luxembourg)."""
    out = []
    for page in range(1, (EURES_PAGES if spot.get("own") else 1) + 1):  # the newest fifty, and for your own titles the rest of the month
        body = {"resultsPerPage": EURES_PAGE, "page": page, "sortSearch": "MOST_RECENT",
                "keywords": [{"keyword": role, "specificSearchCode": "TITLE"}],
                "publicationPeriod": "LAST_MONTH", "occupationUris": [], "skillUris": [], "requiredExperienceCodes": [],
                "positionScheduleCodes": [], "sectorCodes": [], "educationAndQualificationLevelCodes": [], "positionOfferingCodes": [],
                "locationCodes": [spot["cc"]], "euresFlagCodes": [], "otherBenefitsCodes": [], "requiredLanguages": [],
                "minNumberPost": None, "sessionId": "shortlist"}
        try:
            data = json.loads(post(EURES, body))
        except Exception:
            if page == 1:
                raise
            break
        out += parse_eures(data, spot["country"])
        if (data.get("numberRecords") or 0) <= page * EURES_PAGE:
            break
    return out


def parse_jobs_lu(html, today=None):
    out = []
    for card in BeautifulSoup(html or "", "html.parser").select("article.job-list-item"):
        a = card.select_one("a.job-title")
        m = re.search(r"Id=(\d+)", a.get("href", "") if a else "") or re.search(r"(\d+)$", card.get("id", ""))
        if not a or not m:
            continue
        out.append(_find("jl", m[1], " ".join(a.get_text(" ").split()), _text(card, ".recruiter-name"), _text(card, ".location"),
                         f"https://en.jobs.lu/ApplyForJob.aspx?Id={m[1]}", _day(_text(card, ".date"), today), "jobs.lu"))
    return out


def jobs_lu(role, spot, get, post, profile):
    return parse_jobs_lu(get(f"https://en.jobs.lu/Jobs.aspx?{urlencode({'Keywords': role})}"))


def parse_ictjob(html, today=None):
    out = []
    for card in BeautifulSoup(html or "", "html.parser").select("li.search-item"):
        a = card.select_one("a.job-title")
        m = re.search(r"/job/[^/]+/([\w-]+)/?$", a.get("href", "").strip() if a else "")
        if not m:
            continue
        out.append(_find("ict", m[1], " ".join(a.get_text(" ").split()), _text(card, ".job-company"),
                         _text(card, "[itemprop=addressLocality]") or "Luxembourg", a["href"].strip(), _day(_text(card, ".job-date"), today),
                         "ICTjob.lu"))
    return out


def ictjob(role, spot, get, post, profile):
    return parse_ictjob(get(f"https://www.ictjob.lu/en/search-it-jobs?{urlencode({'keywords': role})}"))


def parse_efc(data):
    out = []
    for j in (data or {}).get("data") or []:
        if not j.get("jobId") or not j.get("title") or not j.get("detailsPageUrl"):
            continue
        out.append(_find("efc", j["jobId"], j["title"], j.get("companyName") or "", (j.get("jobLocation") or {}).get("displayName") or "",
                         "https://www.efinancialcareers.com" + j["detailsPageUrl"], _day(j.get("postedDate")), "eFinancialCareers",
                         _plain(j.get("description") or "")))
    return out


def efc(role, spot, get, post, profile):
    """eFinancialCareers: banks, funds and the firms around them."""
    _, _, lat, lon, _ = COUNTRIES[spot["cc"]]
    params = {"q": role, "countryCode2": spot["cc"].upper(), "locationPrecision": "Country", "latitude": lat, "longitude": lon,
              "radius": 50, "radiusUnit": "km", "page": 1, "pageSize": 30}
    # Past the jobs in the country it pads the page with jobs from all over the world; those are not what was asked.
    return [f for f in parse_efc(json.loads(get(f"{EFC}?{urlencode(params)}"))) if country_of(f["location"]) == spot["cc"]]


def parse_amazon(data):
    out = []
    for j in (data or {}).get("jobs") or []:
        if not j.get("id_icims") or not j.get("title"):
            continue
        text = "\n".join(x for x in [_plain(j.get("description") or ""),
                                     j.get("basic_qualifications") and "Basic qualifications\n" + _plain(j["basic_qualifications"]),
                                     j.get("preferred_qualifications") and "Preferred qualifications\n" + _plain(j["preferred_qualifications"])]
                         if x)
        out.append(_find("amz", j["id_icims"], j["title"], "Amazon", j.get("normalized_location") or j.get("location") or "",
                         "https://www.amazon.jobs" + (j.get("job_path") or f"/en/jobs/{j['id_icims']}"), _day(j.get("posted_date")),
                         "Amazon", text))
    return out


def amazon(role, spot, get, post, profile):
    """Amazon's own job site: one employer, but one of the largest in Luxembourg, and it publishes a plain search feed."""
    params = {"base_query": role, "country": COUNTRIES[spot["cc"]][1], "result_limit": 20, "sort": "recent"}
    return parse_amazon(json.loads(get(f"https://www.amazon.jobs/en/search.json?{urlencode(params)}")))


def _next_data(html):
    node = BeautifulSoup(html or "", "html.parser").select_one("script#__NEXT_DATA__")
    data = json.loads(node.string) if node and node.string else {}
    return [q.get("state", {}).get("data") for q in data.get("props", {}).get("pageProps", {}).get("dehydratedState", {}).get("queries", [])]


def _any_language(value):
    return next((v for v in value.values() if v), "") if isinstance(value, dict) else (value or "")


def parse_jobfinder(html):
    out = []
    for data in _next_data(html):
        for o in (data.get("offers") or []) if isinstance(data, dict) else []:
            offer, title = o.get("offer") or {}, _any_language((o.get("offer") or {}).get("title"))
            if offer.get("id") and title:
                out.append(_find("jf", offer["id"], " ".join(title.split()), (o.get("company") or {}).get("name") or "", "Luxembourg",
                                 f"https://www.jobfinder.lu/en/jobs/{offer['id']}", _day(offer.get("visible_online")), "Jobfinder.lu"))
    return out


def jobfinder(role, spot, get, post, profile):
    return parse_jobfinder(get(f"https://www.jobfinder.lu/en/jobs?{urlencode({'q': role})}"))


def jobfinder_text(html):
    for data in _next_data(html):
        job = ((data.get("offer") or {}).get("job") or {}) if isinstance(data, dict) else {}
        if job.get("description"):
            return _plain(_any_language(job["description"]))
    return ""


_FLIGHT = re.compile(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)')  # the data a Next.js page carries for its own scripts


def parse_talent(html, cc="lu"):
    try:
        flat = "".join(json.loads(c) for c in _FLIGHT.findall(html or ""))
        at = flat.find('"jobs":[')
        jobs = json.JSONDecoder().raw_decode(flat[at + 7:])[0] if at >= 0 else []
    except ValueError:
        return []
    out = []
    for j in jobs:
        if not isinstance(j, dict) or not j.get("id") or not j.get("source_title"):
            continue
        town = j.get("enrich_geo_city") or (j.get("source_location") or "").split(",")[0].strip()
        out.append(_find("tal", j["id"], " ".join(j["source_title"].split()), j.get("enrich_company_name") or "",
                         ", ".join(x for x in (town, COUNTRIES[cc][0]) if x), f"https://{cc}.talent.com/view?id={j['id']}",
                         _day(j.get("system_date_found")), "Talent.com"))
    return out


def talent(role, spot, get, post, profile):
    """Talent.com gathers postings from employers' own pages and from small job sites the others do not carry."""
    return parse_talent(get(f"https://{spot['cc']}.talent.com/jobs?{urlencode({'k': role, 'l': spot['country']})}"), spot["cc"])


def _lines(card):
    return [ln.strip() for ln in card.get_text("\n").split("\n") if ln.strip()]


def _days_ago(lines, today=None):
    """The day a card was posted, from a line like "4 days ago", "Yesterday", "Vor 7 Tagen" or "il y a 18 jours"."""
    for ln in lines:
        if re.fullmatch(r"\d+ \w+ ago|today|yesterday", ln.lower()):
            return _day(ln, today)
        if m := re.fullmatch(r"(?:vor|il y a) (\d+) (stunde|heure|tag|jour|woche|semaine|monat|mois)\w*", ln.lower()):
            days = int(m[1]) * {"stunde": 0, "heure": 0, "tag": 1, "jour": 1, "woche": 7, "semaine": 7}.get(m[2], 30)
            return ((today or date.today()) - timedelta(days=days)).isoformat()
    return ""


def parse_xing(html, today=None):
    """The result cards of a XING job search. XING also lists what its partners advertise, Moovijob among them."""
    out = []
    for card in BeautifulSoup(html or "", "html.parser").select("article[data-testid=job-search-result]"):
        a = card.select_one("a[aria-label][href]")
        lines = _lines(card)
        if not a or a["aria-label"] not in lines:
            continue
        at = lines.index(a["aria-label"])
        link = a["href"] if a["href"].startswith("http") else f"https://www.xing.com{a['href']}"
        num = re.search(r"-(\d{6,})$", a["href"])
        out.append(_find("xing", num[1] if num else hashlib.sha1(link.split("?")[0].encode()).hexdigest()[:12], a["aria-label"],
                         *(lines[at + 1:at + 3] + ["", ""])[:2], link.split("?")[0] if num else link, _days_ago(lines, today), "XING"))
    return out


def xing(role, spot, get, post, profile):
    return parse_xing(get(f"https://www.xing.com/jobs/search?{urlencode({'keywords': role, 'location': spot['place'] or spot['country']})}"))


def parse_hellowork(html, today=None):
    out = []
    for card in BeautifulSoup(html or "", "html.parser").select("li[data-id-storage-item-id]"):
        title, company = card.select_one("input[name=title]"), card.select_one("input[name=company]")
        if not title or not company:
            continue
        lines = [ln for ln in _lines(card) if ln != "Super recruteur"]  # a badge some employers carry, between name and place
        place = lines[lines.index(company["value"]) + 1] if company["value"] in lines[:-1] else ""
        out.append(_find("hw", card["data-id-storage-item-id"], title["value"], company["value"], place,
                         f"https://www.hellowork.com/fr-fr/emplois/{card['data-id-storage-item-id']}.html", _days_ago(lines, today), "HelloWork"))
    return out


def hellowork(role, spot, get, post, profile):
    return parse_hellowork(get(f"https://www.hellowork.com/fr-fr/emploi/recherche.html?{urlencode({'k': role, 'l': spot['place'] or spot['country']})}"))


def parse_alleyes(html):
    out = []
    for a in BeautifulSoup(html or "", "html.parser").select("a[data-track-event=offer_click][href]"):
        lines, title = _lines(a), " ".join(a.get("data-track-name", "").split())
        day = next((i for i, ln in enumerate(lines) if re.fullmatch(r"\d{2}/\d{2}/\d{4}", ln)), None)
        if title and day:
            out.append(_find("aeom", a["href"].rstrip("/").rsplit("/", 1)[-1], title, a.get("data-track-company", ""), lines[day - 1],
                             f"https://alleyesonme.jobs{a['href']}", _day(lines[day]), "All Eyes On Me"))
    return out


def alleyes(role, spot, get, post, profile):
    """The job site behind Paperjam's job pages. It also carries the state's own vacancies and those of LIST and the university."""
    return parse_alleyes(get(f"https://alleyesonme.jobs/jobs?{urlencode({'search': role})}"))


def parse_silicon(html, today=None):
    out = []
    for card in BeautifulSoup(html or "", "html.parser").select("article.sb-card"):
        a = card.select_one("a.sb-card__link[href]")
        m = re.search(r"[?&]job=([\w-]+)", a["href"] if a else "")
        if not m:
            continue
        out.append(_find("sil", m[1], " ".join(a.get_text(" ").split()), _text(card, ".sb-card__company"), _text(card, ".sb-meta"),
                         a["href"], _days_ago(_lines(card), today), "Silicon Luxembourg"))
    return out


def silicon(role, spot, get, post, profile):
    """Silicon Luxembourg's job pages: start-ups and tech firms, many of which advertise nowhere else."""
    return parse_silicon(get(f"https://www.siliconluxembourg.lu/jobs/?{urlencode({'q': role, 'country': spot['cc'].upper()})}", SLOW_TIMEOUT))


def parse_workable(data):
    out = []
    for j in (data or {}).get("jobs") or []:
        if not j.get("id") or not j.get("title") or not j.get("url"):
            continue
        where = j.get("location") or {}
        text = "\n".join(_plain(j[k]) for k in ("description", "requirementsSection", "benefitsSection") if j.get(k))
        out.append(_find("wk", j["id"], j["title"], (j.get("company") or {}).get("title") or "",
                         ", ".join(x for x in (where.get("city"), where.get("countryName")) if x), j["url"], _day(j.get("created")),
                         "Workable", text))
    return out


def workable(role, spot, get, post, profile):
    """The jobs of every company that hires through Workable, which small firms and start-ups often do."""
    found = parse_workable(json.loads(get(f"https://jobs.workable.com/api/v1/jobs?{urlencode({'query': role, 'location': spot['country']})}")))
    return [f for f in found if country_of(f["location"]) == spot["cc"]]


def parse_stepstone(html, today=None):
    out = []
    for card in BeautifulSoup(html or "", "html.parser").select("article[data-at=job-item]"):
        a, m = card.select_one("a[data-at=job-item-title][href]"), re.search(r"(\d+)$", card.get("id", ""))
        place = _text(card, "[data-at=job-item-location]")
        if not a or not m or not place or re.search(r"bundesweit|deutschland|germany|europa", place, re.I):
            continue  # it fills the page with jobs "anywhere in Germany" when the town has few
        link = a["href"] if a["href"].startswith("http") else f"https://www.stepstone.de{a['href']}"
        out.append(_find("ss", m[1], " ".join(a.get_text(" ").split()), _text(card, "[data-at=job-item-company-name]"), place,
                         link.split("?")[0], _days_ago([_text(card, "[data-at=job-item-timeago]")], today), "StepStone"))
    return out


def stepstone(role, spot, get, post, profile):
    """Germany's largest job site, asked for a town and thirty kilometres around it."""
    path = "/".join(quote("-".join(x.lower().split())) for x in (role, f"in {spot['place']}"))
    return parse_stepstone(get(f"https://www.stepstone.de/jobs/{path}?radius=30"))


# key, name, where it works ("any" place, a known "country", or only one country such as "lu"), and whether its search
# matches any single word
SOURCES = [
    ("linkedin", "LinkedIn", "any", False, linkedin),
    ("jobs_lu", "jobs.lu", "lu", True, jobs_lu),
    ("ictjob", "ICTjob.lu", "lu", True, ictjob),
    ("efc", "eFinancialCareers", "country", True, efc),
    ("amazon", "Amazon", "country", True, amazon),
    ("jobfinder", "Jobfinder.lu", "lu", True, jobfinder),
    ("eures", "EURES", "country", True, eures),
    ("talent", "Talent.com", "country", True, talent),
    ("xing", "XING", "country", True, xing),
    ("hellowork", "HelloWork", "country", True, hellowork),
    ("alleyes", "All Eyes On Me", "lu", True, alleyes),
    ("silicon", "Silicon Luxembourg", "country", True, silicon),
    ("workable", "Workable", "country", True, workable),
    ("stepstone", "StepStone", "de", True, stepstone),
]


def _spots(key, scope, places, border=False):
    """Where one source is asked: every place for a source that takes any place name, each country once for the others.
    With `border`, the towns just across the border follow, for the sources that can be asked for a town there."""
    out = []
    for p in places:
        cc = country_of(p)
        spot = {"place": p, "cc": cc, "country": COUNTRIES[cc][0] if cc else ""}
        if scope == "any" or (cc and scope in ("country", cc) and cc not in [s["cc"] for s in out]):
            out.append(spot)
    for home in dict.fromkeys(country_of(p) for p in places) if border else ():
        out += [{"place": town, "cc": cc, "country": COUNTRIES[cc][0], "near": True}
                for town, cc in BORDER.get(home, []) if cc in NEAR.get(key, "").split()]
    return out


def search(profile, fetch=ingest.fetch, post=ingest.post_json, pause=1.0, sleep=time.sleep, sources=None, report=None,
           days=DEEP_DAYS, limit=LIMIT):
    """Every listing found for the profile, each job once, however many sites carry it. `report` (a dict) gets, per
    source name, how many it gave and whether it answered. `days` is how far back to look, on the sites that can be
    told. A site still busy after `limit` seconds counts as not answering. Raises only when no request went through."""
    asks = queries(profile)
    roles = [q for q, wide in asks if not wide]
    places = [p for p in profile.get("where") or [] if p.strip()][:MAX_PLACES] or [""]

    def paced(send, gap):
        """The same door, but never two requests to one site less than `gap` seconds apart."""
        state = {"n": 0}

        def ask(*args):
            if state["n"]:
                sleep(gap)
            state["n"] += 1
            return send(*args)
        return ask

    def run(source):
        key, name, scope, loose, ask = source
        gap = max(pause, PAUSE.get(key, 0)) if pause else 0
        got, failed, asked, get, send, row = [], 0, 0, paced(fetch, gap), paced(post, gap), 0
        for spot in _spots(key, scope, places, profile.get("border")):
            for role, wide in asks:
                if (wide and (spot.get("near") or key in SLOW)) or row == 2:
                    continue  # across the border only your own job titles; a site that failed twice running is left alone
                asked += 1
                sure = not (loose or wide or spot.get("near"))  # a small town with few such jobs gets padded with any job
                try:
                    # `own` marks one of your own titles at home: the searches worth reading past the first page.
                    found = ask(role, {**spot, "own": not (wide or spot.get("near")), "days": days}, get, send, profile)
                    row = 0
                except Exception:
                    failed, row = failed + 1, row + 1
                    continue
                got += [{**f, "query": role, "near": bool(spot.get("near"))} for f in found if sure or relevant(f["title"], profile)]
        return name, got[:MAX_PER_SOURCE * len(asks)], asked, failed

    def run_boards(links):
        from . import boards
        got, failed = [], 0
        for link in links:
            try:
                got += boards.jobs(boards.board(link), profile, paced(fetch, pause), paced(post, pause))
            except Exception:
                failed += 1
        return "Company sites", got, len(links), failed

    chosen = [s for s in SOURCES if sources is None or s[0] in sources]
    links = [c for c in profile.get("companies") or [] if sources is None or "boards" in sources] if roles else []
    pool = ThreadPoolExecutor(max_workers=max(1, len(chosen) + 1))
    # A company's own page comes first: when a job is there and on a job site, the one from the employer stays.
    tasks = ([(pool.submit(run_boards, links), "Company sites")] if links else []) + [(pool.submit(run, s), s[1]) for s in chosen]
    wait([t for t, _ in tasks], timeout=limit)
    pool.shutdown(wait=False, cancel_futures=True)  # a site that hangs is left behind, not waited for
    results = [t.result() if t.done() else (name, [], 1, 1) for t, name in tasks]

    ids, seen, out, kept = set(), Seen(), [], {}
    for name, got, _, _ in results:
        for f in got:
            f = {**f, "title": clean_title(f["title"])}
            if f["id"] in ids or seen.has(f["company"], f["title"]):
                continue
            ids.add(f["id"])
            seen.add(f["company"], f["title"])
            out.append(f)
            kept[name] = kept.get(name, 0) + 1
    if report is not None:
        for name, _, asked, failed in results:
            if asked:
                report[name] = {"found": kept.get(name, 0), "ok": failed < asked}
    asked, failed = sum(r[2] for r in results), sum(r[3] for r in results)
    if asked and failed == asked:
        raise RuntimeError("The job search did not answer. Try again in a few minutes.")
    return out


# What a site puts on a posting's page that is not the posting: other jobs, its menus, its sign-up panels. Left in,
# the "Senior Data Engineer" of the job next door makes a junior job read as senior.
NOT_THE_POSTING = {"Talent.com": "aside, [class*=JobCard_]",
                   "HelloWork": "aside, nav, dialog, footer, header, turbo-frame, button, form, #coach-panel"}


def read(find, fetch=ingest.fetch):
    """The full text of a found posting, from its own page."""
    from . import boards
    if find.get("source") == "Jobfinder.lu":
        return jobfinder_text(fetch(find["link"]))
    if find.get("source") == "Silicon Luxembourg":
        return ingest.parse_posting(fetch(find["link"], SLOW_TIMEOUT), find["link"]).get("text") or ""
    if around := NOT_THE_POSTING.get(find.get("source")):
        soup = BeautifulSoup(fetch(find["link"]), "html.parser")
        for part in soup.select(around):
            part.decompose()
        return ingest.parse_posting(str(soup), find["link"]).get("text") or ""
    if (text := boards.read(find["link"], fetch)) is not None:
        return text
    return ingest.read_posting(find["link"], fetch=fetch).get("text") or ""


CLOSED = re.compile(r"no longer accepting applications|job (?:is no longer available|has expired|has been filled)|position has been filled|"
                    r"n'accepte plus de candidatures|cette offre n'est plus (?:disponible|en ligne)|offre (?:expirée|pourvue)|"
                    r"stelle ist nicht mehr|stellenanzeige ist (?:abgelaufen|nicht mehr)", re.I)


def gone(find, fetch=ingest.fetch):
    """Has this posting been taken down? Yes when its page is no longer there or says the job is closed. A page that
    does not answer right now says nothing, and neither does one that cannot be read at all."""
    try:
        html = fetch(ingest.linkedin_guest_url(find["link"]) or find["link"])
    except requests.HTTPError as e:
        return getattr(e.response, "status_code", 0) in (404, 410)
    except Exception:
        return False
    soup = BeautifulSoup(html or "", "html.parser")
    for part in soup(["script", "style", "template"]):
        part.decompose()  # a site keeps the sentence "this job has expired" in its scripts for every page, live or not
    return bool(CLOSED.search(soup.get_text(" ")))


class Finds:
    """What a search turned up, kept in the database: new ones to look at, and the ones you saved or skipped,
    so the same job never comes back."""

    COLS = ["id", "title", "company", "location", "link", "source", "posted", "score", "fit", "facts", "reasons", "text",
            "work_setup", "distance_km", "state", "read", "found_at", "why", "level", "checked_at"]

    def __init__(self, con):
        self.con = con
        con.execute("""CREATE TABLE IF NOT EXISTS finds (
            id TEXT PRIMARY KEY, title TEXT NOT NULL, company TEXT DEFAULT '', location TEXT DEFAULT '', link TEXT DEFAULT '',
            source TEXT DEFAULT '', posted TEXT DEFAULT '', score INTEGER, fit TEXT DEFAULT '', facts TEXT DEFAULT '',
            reasons TEXT DEFAULT '', text TEXT DEFAULT '', work_setup TEXT DEFAULT '', distance_km REAL,
            state TEXT NOT NULL DEFAULT 'new', read INTEGER DEFAULT 0, found_at TEXT NOT NULL)""")
        have = {r[1] for r in con.execute("PRAGMA table_info(finds)")}
        for col in ("why", "level", "checked_at"):  # why you skipped it, the level you corrected it to, when its page was last looked at
            if col not in have:
                con.execute(f"ALTER TABLE finds ADD COLUMN {col} TEXT DEFAULT ''")
        con.commit()

    def get(self, fid):
        r = self.con.execute("SELECT * FROM finds WHERE id = ?", (fid,)).fetchone()
        return dict(r) if r else None

    def known(self, fid):
        return self.con.execute("SELECT 1 FROM finds WHERE id = ?", (fid,)).fetchone() is not None

    def seen(self):
        """Everything ever found, so a job skipped on one site does not return from another."""
        return Seen((r["company"], r["title"]) for r in self.con.execute("SELECT company, title FROM finds"))

    def add(self, f):
        row = {k: f.get(k) for k in self.COLS if k in f}
        row.setdefault("found_at", db.now())
        cols = list(row)
        self.con.execute(f"INSERT OR IGNORE INTO finds ({','.join(cols)}) VALUES ({','.join('?' * len(cols))})", [row[c] for c in cols])
        self.con.commit()

    def update(self, fid, fields):
        fields = {k: v for k, v in fields.items() if k in self.COLS and k != "id"}
        if fields:
            self.con.execute(f"UPDATE finds SET {', '.join(f'{k} = ?' for k in fields)} WHERE id = ?", [*fields.values(), fid])
            self.con.commit()
        return self.get(fid)

    def stale(self, before, limit):
        """The open finds whose page nobody has looked at since `before`, the longest wait first."""
        return [dict(r) for r in self.con.execute(
            "SELECT * FROM finds WHERE state = 'new' AND source != 'Indeed' AND COALESCE(NULLIF(checked_at, ''), found_at) < ? "
            "ORDER BY COALESCE(NULLIF(checked_at, ''), found_at) LIMIT ?", (before, limit))]

    def new(self):
        return [dict(r) for r in self.con.execute("SELECT * FROM finds WHERE state = 'new' ORDER BY score DESC, posted DESC")]

    def all(self):
        """Every find in any state: new, saved, skipped, "twin" (the same posting as another one, shown once) or
        "gone" (the posting was taken down before you decided)."""
        return [dict(r) for r in self.con.execute("SELECT * FROM finds ORDER BY found_at")]
