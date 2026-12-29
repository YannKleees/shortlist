# Sift
REMARK: Most of the things for this is vibe coded because this is for personal use i want to actually use this to find the jobs that fit best for myself
Sift used to be called Shortlist: the repository, the Python package and the database file keep that name.

A job search app for you and the people who help you. Paste a link from LinkedIn, Indeed or any site, and Sift reads the posting and tells you how well it fits: the field, the level, the work setup, the distance from home, the languages, what you already have and what you would still need. It checks your CV, writes motivation letters, watches your job inbox for replies, and sends a notification to your phone when a company answers.

![A job with its fit score, the kind of work and the reasons](docs/job.jpg)

Your family gets their own account. They find a job, tap Paste, and it is in your list with its fit score. When you apply to a job they sent, they get a notification too.


## What it does

1. **Add a job in one tap.** One box takes a link, a whole list of links (for example an answer from Claude or a message from a friend), or the job description itself. The Paste button reads what you copied. From the iPhone share sheet it works through a small Shortcut, and on Android Sift is in the share menu once installed.
2. **Never the same job twice.** Links are reduced to the real posting, and a job with the same company and role is recognised. If the job is already there, nothing is added; if the new copy says more (for example the full text of a posting that was blocked before), the saved job gets better instead.
3. **Finds jobs for you.** Say which job titles you want, at which level and where. Sift asks fourteen job sites at once (LinkedIn, jobs.lu, ICTjob.lu, Jobfinder.lu, eFinancialCareers, Amazon's job site, Talent.com, XING, HelloWork, All Eyes On Me, Silicon Luxembourg, Workable, StepStone and EURES, the European portal that carries the vacancies of the national employment agencies). It also searches the other names your kind of job goes by ("AI Engineer" when you asked for "Machine Learning Engineer", "Analyste de données" for "Data Analyst"), and if you look for internships or junior roles it searches by subject ("data internship", "stage data"), because those jobs are often named after a team. If you search in Luxembourg you can switch on the towns just across the border (Trier, Saarbrücken, Metz, Arlon). It keeps each job once however many sites carry it, reads the best ones and lists what it found, best fit first, with the site each one came from. While the app runs it also searches by itself every six hours between 8 and 22, and your phone gets a notification when a new job fits. Open one to see what the job is, then save it or skip it; a skipped job never comes back.
   **One job at a time on the phone.** On a phone, Find shows each job as a card: what you would do, the skills, the kind of work and how it fits. Swipe right to save it, left to skip it, or put it off with Later; Undo brings the last one back. List shows them all.
   **Works while the laptop is off.** On the phone, Sift keeps a copy of your jobs. Whatever you change without the laptop (a status, a note, a job to add, a find to save or skip) waits on the phone and is sent when the laptop is back. Searching, letters and mail need the laptop.
4. **What the job actually is.** Each job shows what you would do, taken from the posting itself, and what kind of work fills the day (modelling, reporting, data engineering, software, client work), so a "Data Scientist" who mostly builds dashboards is plain to see. Next to it: the years of experience and the degree it asks for, against your own.
5. **Where it is.** A map shows every job as a pin, next to the list. Each job shows the way from your home and how long it takes by car, by bike and on foot, with a link to bus and train times.
6. **Why it fits.** A score from 0 to 100 with one line per reason and its points, then the skills the posting asks for that your CV or your GitHub projects show, the ones you would still need, and the projects worth mentioning.
7. **Accounts for helpers.** Invite your mother, a friend or a partner with a link. They are signed in when they open it, can send jobs, see every job with its fit, and write you a note on a job. They do not see your settings, letters or mail.
8. **CV check.** Upload a PDF, Word file, LaTeX file or the zip Overleaf downloads. Every upload is checked for the basics recruiters look for: length, contact details, LinkedIn, clear sections, results in numbers, strong verbs, dates and named skills. A deep review by Claude (or your local model) scores the CV for the jobs you want and lists concrete fixes and missing keywords. Add your GitHub name under Profile and your public projects count as proof of skills too: Sift reads their descriptions, topics and READMEs.
9. **Letters.** Claude or a local Ollama model writes a draft from your CV and the posting, in English, French, German, Dutch or Luxembourgish. Revise it with one tap (shorter, more formal, more personal, fix grammar) or your own words; every version is kept. Download as Word.
10. **Company replies in the app.** Connect a Gmail or iCloud inbox, read only. Replies, interview invitations and rejections appear in the Inbox and on the job, with the text of the mail, a Reply button and a link to open it in Gmail, and your phone gets a notification. Mails you sent to a company mark the job as applied.
11. **Reminders.** Marking a job as applied sets a follow up ten days later. Once a day you get one notification with the follow ups that are due and the deadlines in the next two days.
12. **People and timeline.** For each job: the recruiters and anyone you know there, and every email, call, reply and interview with its date.
13. **Calendar.** One month and one list for everything with a date: when you applied or wrote, when a company answered and what it said, interviews and calls you planned, follow ups and deadlines. Each kind has its own mark, by shape and not by colour. The people who help you see the same calendar, without the words of your mails. An interview is announced on your phone the day before and on the day. Jobs → Applied has a month of its own above the list: the days you applied on, with the companies, also the ones that are closed by now. Tap a day to see what you sent that day.
14. **One place for each thing.** Mail holds every mail about your applications, sorted into replies, interviews, rejections and what you wrote. Profile holds everything about you. Settings holds what you are looking for, your family, your mailbox, and which notifications you want: a company answers, the search finds a job that fits, somebody sends you a job, the morning summary. A helper can be told when you apply, get an interview or an answer.
15. **Filter what was found.** On Find, a filter sits beside the list (a sheet on a phone): sliders for how long ago a job was posted, the pay per year and the distance from home, and choices for hybrid, remote or on site, job, internship or working student, full time or part time, and the site it came from. Each choice shows how many jobs it leaves. What a posting does not say stays unknown and never matches.
16. **Profile.** One screen for everything about you, one part per screenful: an overview with the few things worth doing next, then CV, skills, GitHub, LinkedIn and letters. Scrolling settles on a part, one turn of the wheel goes to the next, and a rail on the right shows where you are and takes you to any other part. Under Skills, every skill is on one line, with where it shows: on your CV, in how many GitHub projects, on LinkedIn, and how many of your saved and found jobs ask for it. The skills that jobs ask for and you do not show yet are named first. Each GitHub project is checked for what a recruiter looks for (a description, topics, a README that explains it, how to run it, a picture or result, a licence), the ones that need most first. LinkedIn is compared with your CV: headline, About, jobs and projects that are missing, skills, languages, numbers, the profile link. Sift never opens LinkedIn itself; you paste your profile or upload the PDF LinkedIn makes of it.
17. **Career pages.** Name the career pages of companies you would like to work for (Settings → What you are looking for) and every search reads them too: pages on Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee, Personio and Workday. Many jobs are on the employer's page before they reach a job site, and some never do.
18. **Market.** Find → Market reads every posting Sift has found as one set of data: the skills they ask for, with the ones you do not show yet and the one that would complete the most postings; the kinds of job there are, grouped by the skills they name; the languages and years of experience asked; which site brings the jobs that fit. Once you have saved five jobs and skipped five, a small model of your own choices marks the new ones you are likely to save, and says how often it was right on choices it had not seen.
19. **One file.** Everything lives in `shortlist.db`, with a daily backup. Download a copy as JSON under Settings → Account; `POST /api/import/json` reads it back.

| Profile | Calendar |
| --- | --- |
| ![What to do next, then CV, skills, GitHub, LinkedIn and letters](docs/profile.jpg) | ![Applications, answers and interviews by day](docs/calendar.jpg) |

The pictures show made up data. Build the same to look around without your own jobs: `python examples/demo.py demo.db`, then `python -m shortlist --db demo.db --port 8011 --no-backup --no-find --mail-every 0` and sign in as Alex with the password `demo demo`.

## Quick start on your computer

```bash
git clone https://github.com/YannKleees/shortlist.git
cd shortlist
./start.sh          # Windows: double click start.bat
```

The first run creates a virtual environment and installs everything. The app opens at http://127.0.0.1:8000 and asks for your name and a password: that is the owner account. Then upload your CV under Profile and add your first job.

**An icon in your taskbar.** Run `.venv\Scripts\python -m shortlist.launch --shortcut` once. It puts Sift in the Start menu and on the Desktop; right click it in Start and choose **Pin to taskbar**. One click then starts Sift quietly in the background (no black window) and opens it in its own app window. It keeps checking your mail after you close the window.

To start with an empty list, close Sift and run `python -m shortlist --export-csv my-jobs --reset-jobs`. It writes your jobs as CSV files and copies the whole database first; your account, CV and settings stay.

Forgot your password? `python -m shortlist --sign-in-link Yann` prints a one time sign in link.

## Put it online, so your family and your phone can use it

On your computer alone, Sift works fully, but your mother cannot reach it and your phone gets no notifications. Notifications on an iPhone also need a secure https address. Two ways:

**Free: from your own computer, with Tailscale Funnel.** Install [Tailscale](https://tailscale.com), sign in, and run `tailscale funnel --bg 8000` (the first time it gives you a link to switch Funnel on for your account). You get a fixed address like `https://laptop.tail1234.ts.net`. Put it in `.env` as `SHORTLIST_PUBLIC_URL`, restart, and invite people. It works whenever your computer is on and awake.

**Always on: Fly.io, about 3 to 4 euros a month.** A small server in Amsterdam keeps checking your mail and sends notifications while your computer is off. With the [Fly CLI](https://fly.io/docs/flyctl/install/):

```bash
fly launch --no-deploy --copy-config          # choose a unique app name
fly volumes create shortlist_data --size 1 --region ams
fly secrets set ANTHROPIC_API_KEY=sk-ant-... SHORTLIST_PUBLIC_URL=https://<your-app>.fly.dev
fly deploy
```

A server cannot run a local model, so online Sift writes letters with Claude. A letter costs a few cents. Move your data over with the copy from Settings → Account and `POST /api/import/json`.

**Free searches while the laptop is off: GitHub Actions.** Make a **private** repository, clone it, and run `python -m shortlist --cloud path/to/clone` with the [GitHub CLI](https://cli.github.com) signed in. GitHub then searches three times a day and sends the jobs that fit to your phone; a tap opens the posting. Sift takes the finds in when the laptop is back, and never announces one twice. Your CV text, home and notification keys go into an encrypted secret of that repository, and the jobs you know into a file in it. How it works is in `shortlist/cloud.py`.

### A Sift for somebody else

A helper sees your jobs. Somebody who looks for a job of their own gets their own Sift on the same computer: `python -m shortlist --new-person Jill`. It has its own database, address, CV and settings, starts together with yours, and prints the one Tailscale command and the sign in link to send. The link opens a guided setup: password, the app on the Home Screen, the job, the place, the CV and notifications, then the first search starts. Up to two more people, because Funnel opens three ports.

### On the iPhone

1. Open your Sift address in Safari, tap Share, then **Add to Home Screen**. From then on it opens like an app.
2. Open it from the Home Screen, go to Settings, and turn on **Notifications**. iOS 16.4 or newer.
3. Optional, for one tap sharing from LinkedIn: make a Shortcut with one action, **Get Contents of URL**, that POSTs `{"text": Shortcut Input}` to your personal address (`GET /api/me` returns it as `shareUrl`). Turn on Show in Share Sheet.

### Inviting your family

Under You, Family and helpers, type their name and tap **Create invite link**, then **Send link** to share it on WhatsApp or by text. The link works once, for 14 days. If they get a new phone, tap **New link** next to their name.

## How the fit score works

A rule based extractor reads seniority, minimum years, field, work setup, job type and required languages from the title and the posting. The title decides the level first, so "mentoring from senior data scientists" does not make an internship senior. Years only count next to the word experience, and a language only counts as required when the posting asks for it and does not call it a plus. A list of about fifty named skills gives what you have and what you would need, and that feeds the part called What you did. With a Claude key, Claude does the extraction instead.

| Part | Points | Highest when |
|---|---|---|
| Field | 35 | the job title is one you asked for |
| Level | 25 | a level you asked for, and no more years of experience than you have plus one |
| Work setup | 10 | the setup you prefer (hybrid when you have no preference) |
| Distance | 10 | up to 20 km from home, or remote |
| What you did | 20 | your CV and projects show every skill the posting names, you used them often, and the work is the kind you did |

A required language you do not speak costs 15 points. A degree above yours (a PhD when you have a Master's) costs 10; a Master's that is asked for while yours is still running is shown, and costs nothing. Senior roles, and jobs that ask for three or more years beyond your own, are capped at 35.

For a job in Luxembourg the list ends with a Pay row: what the posting says, and what the law gives you at least. That is the social minimum wage (the higher one for skilled work once you hold a degree), and for an internship 30% of it when it is part of your studies or 75% when it is not and runs over 12 weeks. The two amounts are `SSM` and `SSM_SKILLED` in `shortlist/score.py`, as of 1 June 2026; they follow the index, so update them when it moves.

What you asked for lives under Settings → What you are looking for: job titles, levels, work setup, where to search, your years of experience. Your degrees are read from the education lines of your CV. Changing any of it, or the CV, home or language list, updates every job; your own edits stay. Before you fill it in, the general weights in `shortlist/score.py` apply.

On Find, the search bar takes a sentence: "remote python internship within 25 km this week" becomes filter choices (`parseSearch` in `web/logic.js`), and words it does not know are looked up in the postings. What is switched on shows as chips above the list, and a search you use often can be kept. Your feedback changes the order, not the score: when you skip a job you can say why (too senior, wrong field, too far, language, this company), and jobs that share the reason sit six points lower in the list, with the sentence that says so on each of them; a company you skip as a company stays hidden in later searches. A level that was read wrong can be corrected on the job, two jobs can be put side by side, and jobs found together arrive as one notification. With that notification switched off, they are in the morning summary.

The data science is in `shortlist/insights.py`, all scikit-learn on your own machine. The same posting on two sites under two names is told by its words (TF-IDF, cosine of 0.85 or more, and not two employers that are clearly different); the copy that says less is left out. The kinds of job are k-means on the skills each posting names, with the number of groups picked by silhouette, and each group is named by the skills that set it apart. The model of your choices is a logistic regression on TF-IDF words, tested by cross validation before it says anything.

Finding jobs is `shortlist/discover.py`. LinkedIn is read ten results at a time for each of your job titles, until a page holds few of the titles you asked for (ten pages at most): the whole month once a week, the last week in between. Its level filter does nothing in the public search, so none is sent. A search that takes longer than ten minutes stops waiting for the site that hangs. A site that says "not now" (429 or a 5xx) gets one more try and no more, and career pages are read through the feed their hiring system publishes (`shortlist/boards.py`). Each site is one small function that takes a job title and a place and returns listings, so adding a site is adding one function to `SOURCES`. Every site is asked the way a visitor's browser asks it, without an account. A site that answers with a captcha or a login wall is not a source, and nothing in the code tries to get around one: that rules out Indeed, Monster, Moovijob and Glassdoor (Moovijob's vacancies still arrive through EURES). Indeed comes in by mail instead: save a job alert on Indeed for the mailbox Sift watches, and every job in an alert mail shows up in Find (`mail.indeed_alert`), with its title, company and place; the posting itself stays on Indeed. Listings you got from such a site another way, for example through Indeed's own connector for an AI assistant, can be handed in with `POST /api/finds/import` (`{"items": [{"title", "company", "location", "link", "posted", "text"}]}`) and are then treated like the results of a search. jobs.lu, ICTjob.lu, Jobfinder.lu and All Eyes On Me are asked only when you search in Luxembourg, StepStone only for a town in Germany; EURES, eFinancialCareers, Amazon and the others for any country the code knows by name. The towns across the border (`BORDER`) are asked only of the sites that can search a town (`NEAR`), and only for your own job titles. A job found for a border town but more than 90 km from home is left out (`NEAR_KM`). While the app runs it also looks at the pages of the open finds, a few per search and each at most once a week, and takes out the ones whose posting was taken down (`discover.gone`). A site that fails twice running is left alone for the rest of that search. LinkedIn's and eFinancialCareers' terms do not welcome automated reading, so the requests are few and three seconds apart on LinkedIn; leave them out of `SOURCES` if you would rather not.

What the job is comes from `shortlist/brief.py`, with plain rules and no model: the bullets under the heading that says what you do (in English, French or German), the kinds of work counted by the words the posting uses, and the sentence that names a degree.

## Configuration

Put these in `.env` (copied from `.env.example` on the first start), or set them on your host.

| Variable | Default | Purpose |
|---|---|---|
| `SHORTLIST_PUBLIC_URL` | none | the https address people use, for invite links and the share button |
| `ANTHROPIC_API_KEY` | none | Claude for letters, CV reviews and extraction; can also be set in the app |
| `SHORTLIST_LETTER_MODEL` | `claude-opus-5-5` | Claude model for letters and reviews |
| `OLLAMA_URL`, `OLLAMA_MODEL` | `http://localhost:11434`, `llama3.1:8b` | local model when there is no Claude key |
| `SHORTLIST_DB` | `shortlist.db` | database file |
| `SHORTLIST_BACKUPS` | `backups/` next to the database | daily copies, the newest 14 are kept |
| `SHORTLIST_MAIL_MINUTES` | `10` | minutes between mail checks, 0 for by hand only |

Start options: `--db`, `--port`, `--host`, `--no-browser`, `--no-backup`, `--mail-every`, `--sign-in-link NAME`.

### With Docker

`docker compose up -d --build` runs Sift and Ollama side by side on http://localhost:8000, with the database in the `shortlist-data` volume. Add `-f docker-compose.gpu.yml` for an NVIDIA GPU. `make backup` copies the database out.

## Security and privacy

Passwords are hashed with scrypt. Sessions and invite links are random tokens of which only a SHA-256 is stored, so a copy of the database cannot be used to sign in. The session cookie is HttpOnly, SameSite=Lax and Secure on https, and requests that change data from another site are refused. Ten wrong passwords from one address lock sign in from that address for ten minutes. Every page is sent with a content security policy (scripts only from the app itself), may not be framed by another site, and asks search engines not to list it, because the app can stand on the open internet. Helpers can only read jobs, add jobs and write notes.

`shortlist.db`, backups, exports, `.env` and CV files are in `.gitignore`. The outgoing requests are the job pages you add, the public job search of the eight sites listed under Find when you use it, the career pages you named (one request per job title and site, a second apart, then the postings you open), a Wikipedia lookup for the company, OpenStreetMap for places, map tiles and travel times (Nominatim, tile.openstreetmap.org, routing.openstreetmap.de), your Gmail inbox over IMAP (read only), your public GitHub repositories if you add your name, Claude if you set a key, and the push services of Apple, Google and Mozilla for notifications. The Gmail app password and the Claude key stay in the database on your machine or server and are never shown again or exported.

## API

The app is a small JSON API that you can also script against; interactive docs are at `/docs`.

| Method and path | Purpose |
|---|---|
| `GET /api/auth/state`, `POST /api/auth/setup`, `/login`, `/logout`, `/join` | accounts and invitations |
| `GET, PUT /api/me` | your name and password, your share address |
| `GET /api/people`, `POST /api/people/invite`, `POST /api/people/{id}/link`, `DELETE /api/people/{id}` | helpers (owner) |
| `POST /api/jobs/add` | add anything pasted: a link, a list of links or a job text; says what was added, already there or improved |
| `POST /api/share?key=...` | the same for the iPhone share sheet, with a personal key instead of a sign in |
| `GET, POST /api/jobs`, `GET, PATCH, DELETE /api/jobs/{id}` | jobs |
| `POST /api/jobs/{id}/text`, `/notes`, `/contacts`, `/events`, `/letters` | job text, helper notes, people, timeline, letters |
| `GET /api/finds`, `POST /api/finds/search`, `POST /api/finds/{id}/read`, `/save`, `/skip` | jobs found for your profile: search, read one in full, save or skip it |
| `GET /api/market` | what the postings ask for, the kinds of job, the sites, and the model of your choices |
| `POST /api/cv`, `POST /api/cv/review` | upload and review your CV |
| `PUT /api/github`, `POST /api/github/refresh` | add your GitHub name, read your projects again |
| `POST /api/push/subscribe`, `/api/push/test` | notifications |
| `GET /api/portfolio`, `PUT /api/linkedin`, `POST /api/linkedin/file` | skills across CV, GitHub and LinkedIn; your LinkedIn profile as pasted text or PDF |
| `GET /api/calendar` | everything that happened or is planned, by day (helpers get it without mail text) |
| `GET /api/letters` | every letter, newest first |
| `GET /api/mails`, `POST /api/mails/seen` | the inbox: replies with their text, and what you have read |
| `POST /api/mail/check`, `PUT /api/settings`, `GET /api/export`, `POST /api/import/json` | mail, settings, moving data |

## Tests

```bash
pip install -e ".[dev]"
pytest -q        # accounts, permissions, adding and merging jobs, finding jobs, career pages, the market and the model of your choices, what a job is, notifications, CV review, letters, mail, scoring
npm test         # front end logic
ruff check .
```

GitHub Actions runs the linter, both test suites on Python 3.11 and 3.13, and builds and smoke tests the Docker image.

## Project structure

```
shortlist/
  server.py       FastAPI app: accounts, permissions, JSON API
  db.py           SQLite schema, migration, queries, accounts and sessions
  ingest.py       reading links, shared text and pasted postings
  scoring.py, score.py, extract.py, skills.py, similarity.py   fit score, reasons, have and need
  brief.py        what a job is: tasks, kinds of work, the degree asked against yours
  discover.py     finding jobs: the job sites it asks, telling the same job on two sites apart, and what was found, saved or skipped
  boards.py       company career pages: seven hiring systems, each read through its public feed
  insights.py     the postings as data: copies of one posting, the market, kinds of job, the model of your choices
  cvreview.py     CV checks and the deep review
  github.py       your public repositories and their READMEs
  portfolio.py    skills across CV, GitHub and LinkedIn, and the checks on each
  llm.py          Claude or Ollama
  letters.py      letter prompts and Word export
  push.py         Web Push notifications
  mail.py         read only Gmail: shared jobs, applications, replies
  launch.py       the taskbar icon: starts the server quietly and opens the app window
  cloud.py        the search on GitHub for the hours when the laptop is off
  reset.py        the job list as CSV files, and starting again with an empty one
  geo.py          OpenStreetMap places, distances and routes
web/              the app: one page, plain JavaScript and CSS, a service worker for notifications
docs/             the older mail based helper page (still works)
fly.toml          always on hosting on Fly.io
```

## Design notes

The interface is built for a phone first and for people who do not like technology. Every button is at least 44 points tall, the main action sits in the thumb zone of the tab bar, and the layout respects the iPhone's safe areas. Colours are defined in OKLCH so light and dark mode keep the same contrast. Titles use Bricolage Grotesque (self hosted, SIL Open Font License) with a metric matched fallback, body text the system font, and numbers rounded tabular figures, so scores and counts never jiggle.

The look is black on white and nothing else: hairlines instead of boxes, weight instead of colour. How well a job fits shows in how full its score box is (solid, outlined, thin, dashed), and the kinds of work are one bar in shades of grey. The only colour is a red for errors and for deleting. Text is Bricolage Grotesque; numbers and small labels are IBM Plex Mono. The map is Leaflet (in `web/vendor`, BSD licence) on OpenStreetMap tiles in grey, so pins and routes stand out.

Motion has a job to do. Screens slide in the direction you move: deeper to the right, back to the left, tabs sideways in tab bar order, while the job's title and score glide from the list into the job page. The list switcher and every press spring a little. Each screen leads with the one thing to do next; details such as the reasons behind a score, dates and the timeline wait behind one tap. Sheets spring up from the bottom and can be pulled down, menus grow from the button that opened them, folds open with a real height animation, and applying for a job sets off a small burst of confetti. Everything is interruptible, uses only transform and opacity where it moves, and calms down when the phone asks for reduced motion.

## License

MIT
