"""Start the job list again: everything goes into CSV files and a full copy of the database first, then the jobs go.

    python -m shortlist --export-csv my-jobs                 only write the CSV files
    python -m shortlist --export-csv my-jobs --reset-jobs    write them, then empty the list
"""

import csv
import sqlite3
from datetime import datetime
from pathlib import Path

from . import db

TABLES = {"jobs": "SELECT * FROM jobs ORDER BY created_at",
          "timeline": "SELECT j.company, j.role, e.* FROM events e JOIN jobs j ON j.id = e.job_id ORDER BY e.date, e.id",
          "people": "SELECT j.company, j.role AS job, c.* FROM contacts c JOIN jobs j ON j.id = c.job_id ORDER BY c.id",
          "found": "SELECT id, title, company, location, link, source, posted, score, fit, state, why, found_at FROM finds ORDER BY found_at"}


def export_csv(path, folder):
    """One CSV file per table. Returns the number of rows in each."""
    out, counts = Path(folder), {}
    out.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path)
    for name, query in TABLES.items():
        try:
            cur = con.execute(query)
        except sqlite3.OperationalError:  # nothing was ever searched, so there is no table of finds
            continue
        rows = cur.fetchall()
        with open(out / f"{name}.csv", "w", newline="", encoding="utf-8-sig") as f:  # with the mark Excel needs for accents
            w = csv.writer(f)
            w.writerow([c[0] for c in cur.description])
            w.writerows(rows)
        counts[name] = len(rows)
    con.close()
    return counts


def reset_jobs(path):
    """Copy the whole database, then remove the jobs and what the search found. Your account, CV, settings, hidden
    companies and the list of mails already read stay. Returns where the copy is."""
    src = Path(path)
    copy = src.with_name(f"{src.stem}-before-reset-{datetime.now():%Y-%m-%d-%H%M%S}.db")
    a, b = sqlite3.connect(src), sqlite3.connect(copy)
    a.backup(b)
    a.close(), b.close()
    con = db.connect(path)
    for table in ("contacts", "events", "letters", "mails", "jobs"):
        con.execute(f"DELETE FROM {table}")
    if con.execute("SELECT 1 FROM sqlite_master WHERE name = 'finds'").fetchone():
        con.execute("DELETE FROM finds")
    con.execute("DELETE FROM settings WHERE key IN ('finds_at', 'finds_deep', 'finds_sources', 'finds_told')")
    con.commit()
    return copy
