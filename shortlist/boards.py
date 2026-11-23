"""Company career pages: the jobs an employer lists on its own site, before they reach a job site (many never do).

Most career pages run on one of a few hiring systems, and each of those publishes the open jobs as a plain feed for
exactly this use. Give the link of a career page and `board` says which system it is; `jobs` reads its feed. Seven
systems are known: Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee, Personio and Workday."""

import html
import json
import re
from urllib.parse import quote, urlencode

from bs4 import BeautifulSoup

from . import discover

SOURCE = "Company site"
MAX_BOARDS, MAX_PER_BOARD = 12, 25

KINDS = [
    ("greenhouse", r"(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io/(?:embed/job_board\?for=)?(?P<key>[\w-]+)"),
    ("lever", r"jobs\.(?P<eu>eu\.)?lever\.co/(?P<key>[\w-]+)"),
    ("ashby", r"jobs\.ashbyhq\.com/(?P<key>[\w.%-]+)"),
    ("smartrecruiters", r"(?:jobs|careers)\.smartrecruiters\.com/(?P<key>[\w-]+)"),
    ("workday", r"(?P<key>[\w-]+)\.(?P<wd>wd\d+)\.myworkdayjobs\.com/(?:[a-z]{2}-[A-Z]{2}/)?(?P<site>[\w-]+)"),
    ("recruitee", r"(?P<key>[\w-]+)\.recruitee\.com"),
    ("personio", r"(?P<key>[\w-]+)\.jobs\.personio\.(?P<tld>de|com)"),
]


def board(link):
    """Which hiring system a career page link belongs to: {"kind", "key", "name", ...}, or None for a page this module
    cannot read."""
    for kind, pattern in KINDS:
        if m := re.search(pattern, link or "", re.I):
            d = {k: v for k, v in m.groupdict().items() if v}
            return {"kind": kind, "name": re.sub(r"[-_.]+", " ", d["key"]).title(), **d}
    return None


def clean_links(value):
    """The career pages somebody typed, one per line or comma: only the ones that can be read, each company once."""
    out, seen = [], set()
    for raw in (re.split(r"[\s,]+", value) if isinstance(value, str) else value or []):
        link = str(raw).strip()[:200]
        b = board(link)
        if b and (b["kind"], b["key"].lower()) not in seen:
            seen.add((b["kind"], b["key"].lower()))
            out.append(link if link.startswith("http") else f"https://{link}")
    return out[:MAX_BOARDS]


def _html(text):
    """A description as readable lines. Greenhouse sends its HTML escaped once more."""
    text = text or ""
    return discover._plain(html.unescape(text) if "&lt;" in text else text)


def _greenhouse(b, roles, get, post, keep):
    data = json.loads(get(f"https://boards-api.greenhouse.io/v1/boards/{b['key']}/jobs?content=true"))
    for j in data.get("jobs") or []:
        where = (j.get("location") or {}).get("name") or ""
        if j.get("id") and j.get("title") and keep(j["title"], where):
            yield discover._find("gh", j["id"], j["title"], j.get("company_name") or b["name"], where, j.get("absolute_url") or "",
                                 discover._day(j.get("first_published") or j.get("updated_at")), SOURCE, _html(j.get("content")))


def _lever(b, roles, get, post, keep):
    host = "api.eu.lever.co" if b.get("eu") else "api.lever.co"
    for j in json.loads(get(f"https://{host}/v0/postings/{b['key']}?mode=json")) or []:
        where = (j.get("categories") or {}).get("location") or ""
        if j.get("id") and j.get("text") and keep(j["text"], where):
            parts = [j.get("descriptionPlain") or ""] + [f"{x.get('text') or ''}\n{_html(x.get('content'))}" for x in j.get("lists") or []]
            yield discover._find("lv", j["id"], j["text"], b["name"], where, j.get("hostedUrl") or "", discover._day(j.get("createdAt")),
                                 SOURCE, "\n".join(p.strip() for p in parts + [j.get("additionalPlain") or ""] if p.strip()))


def _ashby(b, roles, get, post, keep):
    for j in json.loads(get(f"https://api.ashbyhq.com/posting-api/job-board/{b['key']}")).get("jobs") or []:
        if j.get("id") and j.get("title") and j.get("isListed", True) and keep(j["title"], j.get("location") or ""):
            yield discover._find("ab", j["id"], j["title"].strip(), b["name"], j.get("location") or "", j.get("jobUrl") or "",
                                 discover._day(j.get("publishedAt")), SOURCE, (j.get("descriptionPlain") or "").strip())


def _recruitee(b, roles, get, post, keep):
    for j in json.loads(get(f"https://{b['key']}.recruitee.com/api/offers/")).get("offers") or []:
        where = ", ".join(x for x in [j.get("city") or "", j.get("country") or ""] if x) or j.get("location") or ""
        if j.get("id") and j.get("title") and keep(j["title"], where):
            text = "\n".join(x for x in [_html(j.get("description")), _html(j.get("requirements"))] if x)
            yield discover._find("rc", j["id"], j["title"], j.get("company_name") or b["name"], where, j.get("careers_url") or "",
                                 discover._day(str(j.get("published_at") or "")[:10]), SOURCE, text)


def _personio(b, roles, get, post, keep):
    base = f"https://{b['key']}.jobs.personio.{b.get('tld', 'de')}"
    for p in BeautifulSoup(get(f"{base}/xml"), "html.parser").find_all("position"):
        one = lambda tag, p=p: (p.find(tag, recursive=False).get_text() if p.find(tag, recursive=False) else "").strip()
        if one("id") and one("name") and keep(one("name"), one("office")):
            text = "\n".join(f"{d.find('name').get_text().strip()}\n{_html(d.find('value').get_text())}"
                             for d in p.find_all("jobdescription") if d.find("name") and d.find("value"))
            yield discover._find("ps", one("id"), one("name"), b["name"], one("office"), f"{base}/job/{one('id')}",
                                 discover._day(one("createdat")), SOURCE, text)


def _smartrecruiters(b, roles, get, post, keep):
    for role in roles:
        url = f"https://api.smartrecruiters.com/v1/companies/{b['key']}/postings?{urlencode({'q': role, 'limit': 50})}"
        for j in json.loads(get(url)).get("content") or []:
            loc = j.get("location") or {}
            where = loc.get("fullLocation") or ", ".join(x for x in [loc.get("city") or "", (loc.get("country") or "").upper()] if x)
            if j.get("id") and j.get("name") and keep(j["name"], where):
                yield discover._find("sr", j["id"], j["name"].strip(), (j.get("company") or {}).get("name") or b["name"], where,
                                     f"https://jobs.smartrecruiters.com/{b['key']}/{j['id']}", discover._day(j.get("releasedDate")), SOURCE)


def _workday(b, roles, get, post, keep, place=""):
    host = f"https://{b['key']}.{b['wd']}.myworkdayjobs.com"
    for role in roles:
        body = {"appliedFacets": {}, "limit": 20, "offset": 0, "searchText": f"{role} {place}".strip()}
        for j in json.loads(post(f"{host}/wday/cxs/{b['key']}/{b['site']}/jobs", body)).get("jobPostings") or []:
            path, where = j.get("externalPath") or "", j.get("locationsText") or ""
            # "2 Locations" says nothing about where; the search already had the place in it, so such a job stays.
            if path and j.get("title") and keep(j["title"], "" if re.fullmatch(r"\d+ Locations", where) else where, lenient=True):
                posted = re.sub(r"^posted\s+|\+", "", (j.get("postedOn") or "").lower())
                yield discover._find("wd", f"{b['key']}-{path.rsplit('_', 1)[-1]}", j["title"], b["name"], where, f"{host}/{b['site']}{path}",
                                     discover._day(posted), SOURCE)


READERS = {"greenhouse": _greenhouse, "lever": _lever, "ashby": _ashby, "recruitee": _recruitee, "personio": _personio,
           "smartrecruiters": _smartrecruiters, "workday": _workday}


def jobs(b, profile, get, post):
    """The open jobs on one career page that the profile asks for: the right kind of title, in a place it names."""
    roles = [r for r in profile.get("roles") or [] if r.strip()][:discover.MAX_ROLES]
    places = [p for p in profile.get("where") or [] if p.strip()]
    countries = {discover.country_of(p) for p in places} - {""}

    def keep(title, where, lenient=False):
        if not discover.relevant(title, profile):
            return False
        if not places or (lenient and not where):
            return True
        folded = discover._fold(where)
        return discover.country_of(where) in countries or any(discover._fold(p) in folded for p in places)

    extra = {"place": places[0] if places else ""} if b["kind"] == "workday" else {}
    out, ids = [], set()
    for f in READERS[b["kind"]](b, roles, get, post, keep, **extra):
        if f["id"] not in ids and f["link"]:
            ids.add(f["id"])
            out.append(f)
    return out[:MAX_PER_BOARD]


def read(link, fetch):
    """The text of a posting on a career page whose own page is drawn by a script, straight from the feed behind it.
    None when the link is an ordinary page."""
    if m := re.match(r"https://([\w-]+)\.(wd\d+)\.myworkdayjobs\.com/([\w-]+)(/job/.+)$", link or ""):
        info = json.loads(fetch(f"https://{m[1]}.{m[2]}.myworkdayjobs.com/wday/cxs/{m[1]}/{m[3]}{m[4]}")).get("jobPostingInfo") or {}
        return _html(info.get("jobDescription"))
    if m := re.match(r"https://jobs\.smartrecruiters\.com/([\w-]+)/(\d+)", link or ""):
        ad = (json.loads(fetch(f"https://api.smartrecruiters.com/v1/companies/{m[1]}/postings/{quote(m[2])}")).get("jobAd") or {}).get("sections") or {}
        parts = [f"{s.get('title') or ''}\n{_html(s.get('text'))}" for s in (ad.get(k) or {} for k in
                                                                              ("jobDescription", "qualifications", "additionalInformation")) if s.get("text")]
        return "\n".join(parts)
    return None
