"""Read a mailbox over IMAP: jobs that people send you, Indeed's job alerts, and mails that show you applied or got an answer.

Only reads. Messages are fetched with BODY.PEEK, so nothing is marked as read, moved or deleted."""

import email
import hashlib
import imaplib
import re
import unicodedata
from dataclasses import dataclass
from datetime import date, timedelta
from email.header import decode_header, make_header
from email.policy import default
from email.utils import getaddresses, parseaddr, parsedate_to_datetime

from bs4 import BeautifulSoup

from .ingest import find_links, looks_like_job

TAG = "[Shortlist]"
JOB_BOARDS = ("linkedin.com", "indeed.", "glassdoor.", "stepstone.", "monster.", "moovijob", "jobs.lu", "xing.com", "google.com")
REJECTION = re.compile(r"unfortunately|regret to|not (?:to )?(?:move|moving) forward|other candidates|not been selected|"
                       r"decided to (?:pursue|proceed with) other|position has been filled|leider|absage|nicht berücksichtigen|"
                       r"malheureusement|pas retenu|ne pas donner suite", re.I)
CONFIRMATION = re.compile(r"thank you for (?:your )?appl|we (?:have )?received your application|application (?:has been )?received|"
                          r"vielen dank für ihre bewerbung|bewerbung (?:ist )?eingegangen|nous avons bien reçu votre candidature|"
                          r"merci pour votre candidature", re.I)
ABOUT_APPLICATION = re.compile(r"your application|application for|you(?: have)? applied|ihre bewerbung|deine bewerbung|votre candidature|"
                               r"candidature (?:pour|au poste)|interview|vorstellungsgespräch|entretien|your (?:profile|cv|resume)|"
                               r"votre (?:profil|cv)|ihr(?:en)? (?:profil|lebenslauf)|recruit|talent acquisition", re.I)
INTERVIEW = re.compile(r"interview|vorstellungsgespräch|entretien|invite you|einladen|kennenlernen|call with", re.I)
FIND_LIMIT, FIND_DAYS = 40, 180  # per company name: the newest mails looked at, and how far back
_FORM = re.compile(r"\s*(?:\([^)]*\)|,?\s*\b(?:s\.?\s?[àa]\.?\s?r\.?\s?l\.?|sarl|s\.?a\.?|gmbh|ag|ltd|llc|inc|plc|sas|se)\b\.?)\s*$", re.I)
_PLACE = re.compile(r"\s*,?\s*\b(?:group|groupe|luxembourg|luxemburg|europe|eu|belux|international)\s*$", re.I)
_DANGLING = re.compile(r"\b(?:a|à|de|du|des|of|in|et|and|for|pour)$|&$", re.I)
_PLAIN_WORDS = {"banque", "bank", "university", "universite", "université", "institute", "institut", "european", "commission",
                "administration", "credit", "crédit", "deutsche", "societe", "société", "groupe", "group", "caisse", "centre",
                "luxembourg", "luxemburg"}


def _cut(name, pattern):
    while (cut := pattern.sub("", name)) != name and cut and not _DANGLING.search(cut):
        name = cut
    return name


def names(company):
    """The ways a company is named in a mail: as saved, without its legal form or country ("PwC Luxembourg" is "PwC" to
    the person writing), and by its first word when that word is a name ("Deloitte" for "Deloitte Tax & Consulting")."""
    full = " ".join((company or "").split())
    short = _cut(_cut(_cut(full, _FORM), _PLACE), _FORM)
    first = short.split()[0].strip(",.") if short.split() else ""
    out = [full, short] + ([first] if len(first) > 4 and first.lower() not in _PLAIN_WORDS else [])
    return [n for i, n in enumerate(out) if len(n) > 2 and n.lower() not in [o.lower() for o in out[:i]]]



@dataclass
class Message:
    uid: str
    msgid: str
    sender: str
    sender_name: str
    to: list
    subject: str
    date: str
    text: str


def _header(v):
    try:
        return str(make_header(decode_header(v or "")))
    except Exception:
        return str(v or "")


def parse_message(uid, raw):
    msg = email.message_from_bytes(raw, policy=default)
    body = msg.get_body(preferencelist=("plain", "html"))
    text = ""
    if body is not None:
        try:
            text = body.get_content()
        except Exception:
            text = (body.get_payload(decode=True) or b"").decode("utf-8", "replace")
        if body.get_content_type() == "text/html":
            text = BeautifulSoup(text, "html.parser").get_text("\n")
    name, addr = parseaddr(_header(msg.get("From")))
    try:
        day = parsedate_to_datetime(msg.get("Date")).date().isoformat()
    except Exception:
        day = ""
    return Message(uid=str(uid), msgid=str(msg.get("Message-ID") or f"uid-{uid}").strip(), sender=addr.lower(), sender_name=name,
                   to=[a.lower() for _, a in getaddresses([_header(msg.get("To")), _header(msg.get("Cc"))]) if a],
                   subject=_header(msg.get("Subject")), date=day, text=text[:20000])


# Who runs a mailbox, by its address: the server to ask and what an app password looks like there.
PROVIDERS = [
    ("Gmail", ("gmail.com", "googlemail.com"), "imap.gmail.com", r"[a-z]{16}"),
    ("iCloud", ("icloud.com", "me.com", "mac.com"), "imap.mail.me.com", r"[a-z]{4}(?:-[a-z]{4}){3}"),
]
NO_IMAP = re.compile(r"@(?:outlook|hotmail|live|msn)\.", re.I)  # Microsoft lets only apps it has registered read a mailbox


def provider(address):
    end = (address or "").lower().rpartition("@")[2]
    return next((p for p in PROVIDERS if end in p[1]), None)


class Mailbox:
    """A thin, read only wrapper around imaplib that also understands Gmail search."""

    def __init__(self, address, password, host="imap.gmail.com", port=993, factory=imaplib.IMAP4_SSL):
        self.address, self.password, self.host, self.port, self.factory = address, password, host, port, factory
        self.imap = None

    def __enter__(self):
        self.imap = self.factory(self.host, self.port)
        self.imap.login(self.address, self.password)
        caps = self.imap.capabilities if isinstance(self.imap.capabilities, tuple | list) else ()
        self.gmail = "X-GM-EXT-1" in [c.decode() if isinstance(c, bytes) else c for c in caps]
        self.special = self._special_folders()
        return self

    def __exit__(self, *exc):
        try:
            self.imap.logout()
        except Exception:
            pass

    def _special_folders(self):
        out = {}
        typ, rows = self.imap.list()
        for row in rows or []:
            line = row.decode("utf-8", "replace") if isinstance(row, bytes) else str(row)
            m = re.match(r'\((?P<flags>[^)]*)\) "?[^ "]*"? (?P<name>.+)$', line)
            if not m:
                continue
            name = m["name"].strip().strip('"')
            for flag in ("\\All", "\\Sent", "\\Junk"):
                if flag.lower() in m["flags"].lower():
                    out[flag] = name
        return out

    def select(self, folder):
        typ, _ = self.imap.select(f'"{folder}"', readonly=True)
        return typ == "OK"

    def uids(self, *criteria):
        typ, data = self.imap.uid("SEARCH", *criteria)
        return (data[0] or b"").split() if typ == "OK" and data else []

    def fetch(self, uids):
        out = []
        for uid in uids:
            typ, data = self.imap.uid("FETCH", uid, "(BODY.PEEK[])")
            raw = next((d[1] for d in data or [] if isinstance(d, tuple)), None)
            if typ == "OK" and raw:
                out.append(parse_message(uid.decode() if isinstance(uid, bytes) else uid, raw))
        return out

    def find(self, words, sent, today=None):
        """Messages mentioning `words`, either sent by you or received: the newest of the last half year. What was
        received is looked for in the spam folder too, where a first mail from a stranger often lands."""
        # IMAP search arguments must be ASCII; mail search ignores accents anyway.
        plain = unicodedata.normalize("NFKD", words).encode("ascii", "ignore").decode()
        plain = re.sub(r'["\\]', "", plain).strip()
        if not plain:
            return []
        since = (today or date.today()) - timedelta(days=FIND_DAYS)
        spam = []
        if not sent and self.special.get("\\Junk") and self.select(self.special["\\Junk"]):
            spam = self.fetch(self.uids("TEXT", f'"{plain}"')[-FIND_LIMIT:])
        if self.gmail and self.special.get("\\All") and self.select(self.special["\\All"]):
            q = f'{"" if sent else "-"}in:sent \\"{plain}\\" after:{since:%Y/%m/%d}'
            return self.fetch(self.uids("X-GM-RAW", f'"{q}"')[-FIND_LIMIT:]) + spam
        folder = self.special.get("\\Sent") if sent else "INBOX"
        if not folder or not self.select(folder):
            return spam
        return self.fetch(self.uids("SINCE", f"{since:%d-%b-%Y}", "TEXT", f'"{plain}"')[-FIND_LIMIT:]) + spam

    def about(self, company, sent):
        """Every mail that names the company in one of the ways it is named, each mail once."""
        seen, out = set(), []
        for name in names(company):
            for m in self.find(name, sent):
                if m.msgid not in seen:
                    seen.add(m.msgid)
                    out.append(m)
        return out

    def new_in_inbox(self, after_uid):
        if not self.select("INBOX"):
            return []
        uids = [u for u in self.uids("UID", f"{int(after_uid) + 1}:*") if int(u) > int(after_uid)]
        return self.fetch(uids[-50:])


# Jobs people send you


def helper_name(msg):
    # The jobs page puts the sender's name in the subject: "[Shortlist] Mama: Data Analyst at Contoso".
    m = re.match(rf"^\s*{re.escape(TAG)}\s*(?P<name>[^:]{{1,40}}):", msg.subject)
    return (m["name"].strip() if m else "") or msg.sender_name or msg.sender.split("@")[0]


def shared_jobs(messages, me=""):
    """Job links in new mails: every link in a mail from the jobs page, and job looking links in any other mail."""
    out = []
    for msg in messages:
        tagged = TAG.lower() in msg.subject.lower()
        if msg.sender == (me or "").lower() and not tagged:
            continue
        links = [u for u in find_links(msg.text + "\n" + msg.subject) if tagged or looks_like_job(u)]
        if not links:
            continue
        note = "\n".join(ln.strip() for ln in msg.text.splitlines() if ln.strip() and not any(u in ln for u in links)
                         and not ln.strip().startswith("—") and "shortlist" not in ln.lower())
        title = re.sub(rf"^\s*{re.escape(TAG)}\s*[^:]{{0,40}}:\s*", "", msg.subject) if tagged else ""
        for u in links:
            out.append({"link": u, "by": helper_name(msg), "note": note[:500], "title": title, "msgid": msg.msgid, "date": msg.date})
    return out


# Job alerts from Indeed

ALERT_LINK = re.compile(r"https://[a-z.]*indeed\.[a-z.]+/(?:pagead/clk|rc/clk|viewjob)\S*")


def indeed_alert(msg):
    """The jobs in one Indeed job alert mail, as listings for Find. Indeed refuses programs on its site, but the alert
    it mails you names every job in a block of lines: the title, "company - place", a line of the posting, its age,
    its link. The words differ per language, the order does not."""
    if not msg.sender.endswith("indeed.com"):
        return []
    out = []
    for block in re.split(r"\n\s*\n", msg.text.replace("\r", "")):
        lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
        if len(lines) < 3 or not ALERT_LINK.fullmatch(lines[-1]):
            continue
        company, _, place = lines[1].rpartition(" - ")
        aged = len(lines) > 3 and len(lines[-2]) < 30
        days = re.search(r"\d+", lines[-2]) if aged else None
        try:
            posted = (date.fromisoformat(msg.date) - timedelta(days=int(days[0]) if days else 0)).isoformat()
        except ValueError:
            posted = ""
        key = re.search(r"[?&]jk=(\w+)", lines[-1])
        out.append({"id": "indeed-" + (key[1] if key else hashlib.sha1(f"{lines[1]}|{lines[0]}".lower().encode()).hexdigest()[:12]),
                    "title": lines[0], "company": company or place, "location": place if company else "", "link": lines[-1],
                    "posted": posted, "source": "Indeed", "text": " ".join(lines[2:-2 if aged else -1])})
    return out


# Did you apply, did they answer


def domain(addr):
    return addr.rsplit("@", 1)[-1].lower() if "@" in addr else ""


QUOTE_START = re.compile(r"^(?:on .{5,120} wrote:|am .{5,120} schrieb .{1,80}:|le .{5,120} a écrit\s?:|-{2,} ?original message|"
                         r"von: |from: .+@|-----ursprüngliche nachricht|________________)", re.I)


def readable(text, limit=4000):
    """The new part of a mail: quoted earlier messages and long blank runs removed."""
    out = []
    for line in (text or "").replace("\r", "").splitlines():
        if QUOTE_START.match(line.strip()):
            break
        if line.lstrip().startswith(">"):
            continue
        out.append(line.rstrip())
    body = re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip()
    return body[:limit]


def looks_like_an_answer(msg, me=""):
    """Could this mail be about an application, whoever sent it? Used for the mails no saved job claims."""
    if msg.sender == (me or "").lower() or any(b in msg.sender for b in JOB_BOARDS) or TAG.lower() in msg.subject.lower():
        return False
    body = msg.subject + "\n" + msg.text
    return bool(REJECTION.search(body) and ABOUT_APPLICATION.search(body) or CONFIRMATION.search(body)
                or re.search(r"your application|ihre bewerbung|deine bewerbung|votre candidature", body, re.I))


def evidence(sent, received, me="", role=""):
    """Turn the mails found for one company into facts: applied on, confirmation, reply, rejection. A mail that names
    the job itself counts as a reply even when it says nothing else that gives it away."""
    me = (me or "").lower()
    job = " ".join(re.findall(r"[a-zà-ÿ]+", re.sub(r"\([^)]*\)", " ", (role or "").lower())))
    job = job if len(job.split()) > 1 else ""
    out, their_domains = [], set()
    for m in sorted(sent, key=lambda m: m.date):
        their_domains.update(domain(a) for a in m.to if a != me and not any(b in a for b in JOB_BOARDS))
        out.append({"kind": "sent", "date": m.date, "subject": m.subject, "msgid": m.msgid, "from": m.sender, "name": "",
                    "body": readable(m.text)})
    for m in sorted(received, key=lambda m: m.date):
        if m.sender == me or any(b in m.sender for b in JOB_BOARDS) or TAG.lower() in m.subject.lower():
            continue
        body = m.subject + "\n" + m.text
        if REJECTION.search(body):
            kind = "rejection"
        elif CONFIRMATION.search(body):
            kind = "confirmation"
        elif domain(m.sender) in their_domains or ABOUT_APPLICATION.search(body) or (job and job in " ".join(body.lower().split())):
            kind = "interview" if INTERVIEW.search(body) else "reply"
        else:
            continue
        out.append({"kind": kind, "date": m.date, "subject": m.subject, "msgid": m.msgid, "from": m.sender, "name": m.sender_name,
                    "body": readable(m.text), "about_application": bool(ABOUT_APPLICATION.search(body))})
    return out
