"""What the postings say when you read them all at once.

Five tools, all on text the app already holds and all with scikit-learn on your own machine:

    twins    the same posting on two sites, told by its words (TF-IDF, cosine) when company and title do not agree
    market   what the jobs out there ask for: skills, languages, years, and which site brings the jobs that fit
    kinds    the kinds of job among them, grouped by the skills they name (k-means, k picked by silhouette)
    trend    how all of that moves from week to week: how many jobs are posted, which skills and fields gain or lose
    Taste    a small model of your own choices: it learns from what you saved and what you skipped
"""

import re
import warnings
from collections import Counter
from datetime import date, timedelta

import numpy as np
from sklearn.cluster import KMeans
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, TfidfTransformer, TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score, silhouette_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import make_pipeline

from .extract import rule_extract
from .skills import find_skills

TWIN, TWIN_TEXT = 0.85, 400  # how alike two postings must be to be one, and how long a text must be to be compared
MIN_EACH = 5  # saved and skipped jobs the taste model wants before it says anything
# Postings come in three languages here; the small words of each say nothing about a job.
STOP = sorted(ENGLISH_STOP_WORDS | set("""
    le la les un une des du de et ou en au aux pour par sur dans avec sans que qui est sont nous vous notre votre nos vos
    ce cette ces il elle ils elles se sa son ses leur leurs plus tout tous toute comme ainsi être avoir fait
    der die das den dem des ein eine einer eines einem einen und oder für mit von zu zur zum im in an auf bei als auch
    wir sie ihr ihre unser unsere sich ist sind wird werden nicht dass wie nach aus über sowie
    job jobs role work working team company experience skills ability strong good knowledge years year
    luxembourg m f d h w""".split()))
YEARS = [("Not stated", lambda y: y is None), ("Up to 1 year", lambda y: y is not None and y <= 1), ("2 years", lambda y: y == 2),
         ("3 to 4 years", lambda y: y in (3, 4)), ("5 or more", lambda y: y is not None and y >= 5)]


def _vectors(texts):
    return TfidfVectorizer(sublinear_tf=True, stop_words=STOP).fit_transform(texts)


def twins(docs, threshold=TWIN):
    """Pairs of postings that are one and the same. `docs` is [(id, text)]; returns [(id, id, how alike)], most alike
    first. Short texts are left out: two three-line adverts look alike without being the same job."""
    docs = [(i, t) for i, t in docs if len(t or "") >= TWIN_TEXT]
    if len(docs) < 2:
        return []
    X = _vectors([t for _, t in docs])
    S = (X @ X.T).toarray()
    pairs = [(docs[a][0], docs[b][0], round(float(S[a, b]), 3)) for a in range(len(docs)) for b in range(a + 1, len(docs)) if S[a, b] >= threshold]
    return sorted(pairs, key=lambda p: -p[2])


def _share(n, total):
    return round(100 * n / total) if total else 0


def market(rows, mine=(), spoken=()):
    """The postings as numbers. `rows` are dicts with title, text, source, score and state; `mine` the skills you can
    show and `spoken` your languages. Everything is counted from the text of the postings, nothing is guessed."""
    rows = [r for r in rows if len(r.get("text") or "") >= TWIN_TEXT]
    n, mine = len(rows), set(mine)
    if not n:
        return {"n": 0}
    facts = [rule_extract(r["text"], r.get("title") or "") for r in rows]
    named = [find_skills(f"{r.get('title') or ''}\n{r['text']}") for r in rows]

    asked = Counter(s for names in named for s in names)
    # A skill you lack matters most where it is the only one missing: learn it and that posting is covered.
    only = Counter(miss[0] for miss in ([s for s in names if s not in mine] for names in named) if len(miss) == 1)
    skills = [{"name": s, "n": c, "share": _share(c, n), "have": s in mine, "only": only.get(s, 0)} for s, c in asked.most_common(12)]
    missing = sorted((s for s in asked if s not in mine), key=lambda s: (-asked[s], -only.get(s, 0)))
    learn = [{"name": s, "n": asked[s], "share": _share(asked[s], n), "only": only.get(s, 0)} for s in missing[:3]] if mine else []

    langs = Counter(lg for f in facts for lg in f["languages_required"])
    years = [f["years_required"] for f in facts]

    sites = {}
    for r in rows:
        s = sites.setdefault(r.get("source") or "Added by hand", {"n": 0, "fit": 0, "saved": 0})
        s["n"] += 1
        s["fit"] += (r.get("score") or 0) >= 60
        s["saved"] += r.get("state") == "saved"
    return {
        "n": n,
        "skills": skills,
        "learn": learn,
        "languages": [{"name": lg, "n": c, "share": _share(c, n), "spoken": lg in spoken} for lg, c in langs.most_common()],
        "years": [{"label": label, "n": sum(1 for y in years if test(y)), "share": _share(sum(1 for y in years if test(y)), n)} for label, test in YEARS],
        "sites": sorted(({"name": k, **v, "share": _share(v["fit"], v["n"])} for k, v in sites.items()), key=lambda s: (-s["fit"], -s["n"])),
        "kinds": kinds(rows, named),
    }


def kinds(rows, named=None, most=5):
    """The kinds of job among the postings, by the skills they name. Each posting becomes a row of skills (weighted so a
    skill every posting names counts little), k-means groups them, and the number of groups is the one whose groups are
    best apart (silhouette). A group is named by the skills that set it apart from the rest."""
    named = named or [find_skills(f"{r.get('title') or ''}\n{r.get('text') or ''}") for r in rows]
    common = [s for s, c in Counter(s for names in named for s in names).items() if c >= 2]
    keep = [i for i, names in enumerate(named) if sum(s in common for s in names) >= 2]
    if len(keep) < 12 or len(common) < 4:
        return []
    M = np.array([[float(s in named[i]) for s in common] for i in keep])
    X = TfidfTransformer().fit_transform(M).toarray()
    best = None
    for k in range(2, min(most, len(keep) // 5) + 1):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")  # fewer different postings than groups asked for: the check below handles it
            labels = KMeans(n_clusters=k, n_init=10, random_state=0).fit_predict(X)
        if len(set(labels)) < k:
            continue
        score = silhouette_score(X, labels)
        if best is None or score > best[0]:
            best = (score, labels)
    if best is None:
        return []
    overall, out = M.mean(axis=0), []
    for c in sorted(set(best[1]), key=lambda c: -int((best[1] == c).sum())):
        inside = best[1] == c
        lift = M[inside].mean(axis=0) - overall
        top = [common[i] for i in np.argsort(-lift)[:3] if lift[i] > 0.05 and M[inside][:, i].mean() >= 0.4]
        members = [rows[keep[i]] for i in np.flatnonzero(inside)]
        scores = [m["score"] for m in members if m.get("score") is not None]
        titles = [t for t, _ in Counter(re.sub(r"\s*[(\[].*?[)\]]", "", m.get("title") or "").strip() for m in members).most_common(2) if t]
        if top:
            out.append({"skills": top, "n": len(members), "score": round(sum(scores) / len(scores)) if scores else None, "titles": titles})
    return out


class Taste:
    """Your own choices as a model. Jobs you saved against jobs you skipped, the words of each weighted by TF-IDF, and
    a logistic regression in between. It is tested on choices it was not shown (cross validation), and it says how
    often it was right, so you can tell how much to believe it."""

    def __init__(self, liked, passed):
        self.liked, self.passed = len(liked), len(passed)
        self.ready, self.right, self.auc, self.pull, self.push = False, None, None, [], []
        if min(self.liked, self.passed) < MIN_EACH:
            return
        docs, y = [*liked, *passed], np.array([1] * self.liked + [0] * self.passed)
        make = lambda: make_pipeline(TfidfVectorizer(sublinear_tf=True, stop_words=STOP, ngram_range=(1, 2), min_df=2, max_features=5000),
                                     LogisticRegression(C=2.0, class_weight="balanced", max_iter=1000))
        try:
            folds = StratifiedKFold(n_splits=min(5, self.liked, self.passed), shuffle=True, random_state=0)
            p = cross_val_predict(make(), docs, y, cv=folds, method="predict_proba")[:, 1]
            self.model = make().fit(docs, y)
        except ValueError:  # the texts share no word at all: nothing to learn from
            return
        self.ready = True
        self.right, self.auc = int(((p >= 0.5) == y).sum()), round(float(roc_auc_score(y, p)), 2)
        words, weights = self.model[0].get_feature_names_out(), self.model[1].coef_[0]
        order = np.argsort(weights)
        self.pull = [words[i] for i in order[::-1][:6] if weights[i] > 0]
        self.push = [words[i] for i in order[:6] if weights[i] < 0]

    @staticmethod
    def doc(title, text):
        return f"{title} {title} {title}\n{text or ''}"  # the title says most, so it counts three times

    def scores(self, docs):
        """How likely you are to save each of these, 0 to 100."""
        if not self.ready or not docs:
            return [None] * len(docs)
        return [int(round(100 * p)) for p in self.model.predict_proba(docs)[:, 1]]

    def api(self):
        return {"ready": self.ready, "liked": self.liked, "passed": self.passed, "need": MIN_EACH, "right": self.right,
                "of": self.liked + self.passed, "auc": self.auc, "pull": self.pull, "push": self.push}


# The market over time

FIELDS = {"data_science": "Data science", "ml_engineering": "ML engineering", "analytics": "Analytics and BI",
          "data_engineering": "Data engineering", "other": "Other"}
WEEK_MIN, PERIOD_MIN = 5, 10  # postings a week, and a period of weeks, need before a share of them is worth showing


def trend(rows, mine=(), today=None, since="", weeks=12, recent=4, top=10):
    """How the postings change from week to week. `rows` are dicts with title, text, company, score and day (the day
    the job was posted). Counts are per week of posting; shares (a skill, a field, what you cover) are taken from the
    postings whose text was read. `since` is the day the watching began: a week before it only holds the postings that
    were still open then, so its count is too low. The last `recent` weeks are set against the weeks before them."""
    today = today or date.today()
    this = today - timedelta(days=today.weekday())
    starts = [this - timedelta(weeks=i) for i in range(weeks - 1, -1, -1)]
    mine, by = set(mine), {s: [] for s in starts}
    for r in rows:
        try:
            day = date.fromisoformat(str(r.get("day") or "")[:10])
        except ValueError:
            continue
        week = day - timedelta(days=day.weekday())
        if week not in by:
            continue
        text, title = r.get("text") or "", r.get("title") or ""
        read = len(text) >= TWIN_TEXT
        named = set(find_skills(f"{title}\n{text}")) if read else set()
        facts = rule_extract(text, title) if read else {}
        by[week].append({**r, "read": read, "named": named, "field": facts.get("domain"), "years": facts.get("years_required"),
                         "cover": len(named & mine) / len(named) if named else None})
    if not any(by.values()):
        return {"n": 0}
    now, before = [r for s in starts[-recent:] for r in by[s]], [r for s in starts[:-recent] for r in by[s]]

    def share(rs, test, least):
        rs = [r for r in rs if r["read"]]
        return _share(sum(1 for r in rs if test(r)), len(rs)) if len(rs) >= least else None

    def cover(rs, least):
        vals = [r["cover"] for r in rs if r["cover"] is not None]
        return round(100 * sum(vals) / len(vals)) if len(vals) >= least else None

    def series(test):
        a, b = share(now, test, PERIOD_MIN), share(before, test, PERIOD_MIN)
        return {"weeks": [share(by[s], test, WEEK_MIN) for s in starts], "now": a, "before": b, "change": a - b if a is not None and b is not None else None}

    asked = Counter(s for r in now + before for s in r["named"])
    ranked = [s for s, _ in sorted(asked.items(), key=lambda x: (-x[1], x[0]))[:top]]  # the most asked, the same order every time
    employers = Counter(r["company"].strip() for s in starts[-8:] for r in by[s] if (r.get("company") or "").strip())
    start = None
    try:
        start = date.fromisoformat(since[:10])
    except ValueError:
        pass
    return {
        "n": len(now) + len(before), "read": sum(1 for r in now + before if r["read"]), "since": start.isoformat() if start else "",
        "weeks": [{"week": s.isoformat(), "n": len(by[s]), "fit": sum(1 for r in by[s] if (r.get("score") or 0) >= 60),
                   "early": bool(start and s + timedelta(days=6) < start), "open": s == this} for s in starts],
        "fit": {"now": sum(1 for r in now if (r.get("score") or 0) >= 60), "before": sum(1 for r in before if (r.get("score") or 0) >= 60)},
        "skills": [{"name": s, "have": s in mine, **series(lambda r, s=s: s in r["named"])} for s in ranked],
        "fields": [{"name": label, **series(lambda r, k=k: r["field"] == k)} for k, label in FIELDS.items()
                   if any(r["field"] == k for r in now + before)],
        "starters": series(lambda r: r["years"] is None or r["years"] <= 1),
        "cover": {"weeks": [cover(by[s], WEEK_MIN) for s in starts], "now": cover(now, PERIOD_MIN), "before": cover(before, PERIOD_MIN)},
        "employers": [{"name": name, "n": n, "best": max((r.get("score") or 0) for s in starts[-8:] for r in by[s] if (r.get("company") or "").strip() == name)}
                      for name, n in employers.most_common(6) if n >= 2],
    }
