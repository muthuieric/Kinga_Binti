# Kinga Binti — Community Narrative Monitor

A trilingual tool for capturing and analysing community narratives to surface early warning signals of harmful traditional practices — specifically **female genital mutilation (FGM)** (*ukeketaji* / *emuratare*) and **child marriage** (*ndoa za mapema* / *esiankiki*) — across **Narok and Kajiado Counties, Kenya**.

Narratives can be entered in **English**, **Swahili (Kiswahili)** or **Maa**, are classified on the fly by a trilingual NLP engine, and are stored with a signed log of consent events.

---

## Table of Contents

1. [How It Works](#1-how-it-works)
2. [How to Interact with This App](#2-how-to-interact-with-this-app)
3. [Architecture](#3-architecture)
4. [Project Structure](#4-project-structure)
5. [API Endpoints](#5-api-endpoints)
6. [Getting Started / Installation](#6-getting-started-installation)
7. [English → Maasai Translation (optional)](#7-english--maasai-translation-optional)
8. [Running Tests](#8-running-tests)
9. [Tech Stack](#9-tech-stack)
10. [Security & Consent](#10-security--consent)

---

## 1. How It Works

1. **Record a story** — A field worker asks for consent and confirms it in the web or phone form; until then every other field is locked. Then they enter the narrative, its language (English, Swahili or Maa), age band, gender, sub-county, partner organisation, and a practice label ("Not sure" is allowed). The form suggests no answers. On the web, audio capture with in-browser recording and transcription preview is available for narrators who speak rather than type.
2. **Consent gate** — Submissions without explicit consent (`consent_given: false`) are rejected immediately with HTTP 400. Nothing is stored or analysed without it.
3. **Trilingual NLP analysis** — The backend matches the text against keyword lexicons for English, Swahili and Maa dialect terms; a trained model can take over the topic later, see [Training a topic model](#training-a-topic-model). It returns a suggested category (FGM / Child Marriage / Other harmful norm / None), a score with per-class breakdown, detected cultural markers, and a stance. Keywords cannot tell support from survivor testimony or denial, so matches without advocacy terms are marked **Needs review** for a person to assess. Everyday uses such as "cutting trees" or "nywele kukatwa" do not count as FGM, but are still marked for review. "Mahali" (place) counts as bride price only in phrases such as "mahali kulipwa", where it stands for "mahari".
4. **Explainable result** — After saving, "What the app noticed" marks the detected words in the story. It is closed at first, because the narrator may still see the screen; weights and scores are under "Technical details". Field workers never get the analysis, because the narrator is often next to them. Reviewers get it only once the story has a saved review, so that it cannot influence their answer. The server leaves it out of its replies in both cases.
5. **Review** — A reviewer reads each story in the review queue and says what it is about, and whether it reports harm, speaks in favour of or against the practice, or none of these. The app's guess is shown only after that answer is saved, here and on every other page. The accuracy page compares the guesses with these answers, for all stories and for each language, and warns while there are fewer than 30 stories to compare. "Not sure" is left out.
6. **Signals & downloads** — "Signals recorded" counts per sub-county what reviewers found, without a risk level. The map is shaded by how many stories were reviewed, not by what was found; with fewer than 5 reviewed stories it says "Too few stories to tell". Stories can be searched and filtered, and downloaded with exactly the filters on the screen: as a table without the story text (CSV), or with the full text (JSON) after a second confirmation.
7. **Works offline** — If the server cannot be reached, narratives are kept encrypted on the phone or in the browser and sent later. See [Offline use](#offline-use).

### Key capabilities

- **Interface languages** — All pages of the web app and all screens of the phone app are in English and Kiswahili. The Kiswahili texts are drafts by the developers, and a Kiswahili speaker must check them before field use, above all those about consent, withdrawal and safeguarding. Maa has a few unchecked labels, marked as such on screen, and shows Kiswahili for the rest. See [Translating the interface](#translating-the-interface).
- **Oral narrative capture** — In-browser recording with playback. English and Kiswahili only; stories in Maa have to be typed, because no speech model writes Maa down well enough yet. Transcribed on your own server, never by the browser's speech recognition, which would send voices to a third party. Recordings are not kept.
- **Words the app noticed** — Marked in the story, with their translations and weights.
- **Field validation** — Automated comparison of NLP predictions against community annotations, with Cohen's Kappa and Macro F1.
- **Stories and consent records** — Searchable stories with sub-county filters and a signed consent log.
- **Consent withdrawal** — Consent can be withdrawn from a narrative's record, which deletes the narrative.
- **Logins and roles** — Everyone logs in, and sees only what their role and organization allow.

---

## 2. How to Interact with This App

### Opening the app

Open **http://localhost:3000** during local development, or `https://YOUR_DOMAIN` on a server, and log in. Accounts are made by an admin; see [Logins, roles and organizations](#logins-roles-and-organizations) for the first one. With a temporary password, the app asks for a new one before anything else.

### Pages

One bar stays at the top of every page, with **Help now** and **Menu**. On wide screens it also shows the main pages of your role. The menu has all other pages your role can open, the language (English, Kiswahili, Maa), your password and **Log out**. A strip below the bar appears only while you are offline or stories are waiting.

| Page | URL path | Who | What it does |
|------|----------|-----|--------------|
| Home | `/` | Anyone, without a login | How stories are recorded, what a narrator consents to, and how to withdraw. Shows no data |
| Overview | `/dashboard` | Every role | Figures on the stories you can see |
| Record a story | `/capture` | Every role | Consent, then the story and its details. The analysis is shown after saving, but only to coordinators and admins |
| Translate | `/translate` | Every role | Drafts of outreach messages (English to Maa or Kiswahili, Kiswahili to English). Every Maa draft says that a Maa speaker must check it. A failed translation shows an error, never a word-by-word text |
| Review stories | `/review` | Reviewer, coordinator, admin | Read one story at a time and answer before seeing the app's guess. Reviewers start here |
| Stories | `/explorer` | Every role | Search, filter and open stories. Withdrawing consent and downloading are here, for the roles that may |
| Signals recorded | `/map` | Reviewer, coordinator, admin | Counts of what reviewers found, by sub-county |
| Accuracy | `/validation` | Reviewer, coordinator, admin | How often the app's guess matches people's answers. Cohen's Kappa and Macro F1 are under "Technical details" |
| Consent records | `/ethics` | Coordinator, admin | When consent was given and withdrawn. Not proof of legal compliance |
| Users | `/admin/users` | Admin | Add users, change roles, set temporary passwords, deactivate accounts. These three ask for a confirmation first |

### Recording a story

Four screens, the same in the web and the phone app:

1. **Consent.** Read the script aloud, in English or Kiswahili, and tap **Yes** or **No**. Nothing can be written or recorded before a yes. A later no deletes what was written.
2. **Story.** Write it, or record the voice (not for Maa: please type those). Recordings are transcribed on your own server only and are not kept. If that fails, **Try the recording again** repeats it.
3. **Details.** Nothing is filled in except the sub-county and language you used last, which are remembered for each user on the device. "Under 18" cannot be saved: the apps offer to delete the story, and the server refuses it, also in imports. Once the partner organisation and the ethics committee have confirmed the rules, set `UNDER_18_CONFIRMED` in both `backend/app/schemas.py` and `frontend/src/shared/domain.ts`, and rebuild everything.
4. **Saved.** Shows the withdrawal code and **Record another**. Giving the code to the narrator is optional.

**Withdrawal code.** `KB-NAR-` and the first 8 characters of the ID that the device chose. It is therefore known offline, and is the same in the consent records after the story was sent.

**Drafts.** An unfinished story is saved on the device while it is written, encrypted like the waiting stories below, one per user. Opening the page again offers **Resume draft** or **Delete draft**. After a page reload the web app asks for the password first. Recordings are never part of a draft.

### Two reviewers for every story

Each story is answered by two people with the role **reviewer**. The second one is not told that there is
an answer already, and sees neither it nor the app's guess before saving their own.

- **Same answer:** the story is settled.
- **Different answers:** it counts as unclear and is set aside, until a third reviewer, a coordinator or an
  admin decides. The two who differ cannot decide it themselves.
- **Accuracy page:** shows how often two reviewers agreed, with Cohen's Kappa from 30 stories on. This uses
  their first answers only, which are never changed.

Coordinators and admins can look up the app's guess, so they are not asked for a second answer, and a story
that one of them reviews first gets none. To measure agreement, let reviewers go first. With only one
reviewer account, everything works with one answer.

"Speaks in favour of the practice" means approval without a report that something happened or that someone
is at risk; otherwise "Reports harm or concern" applies. This definition is a draft: have your experts
confirm it before reviewing starts.

### Privacy on the screen

- Lists and records cover story texts until you tap **Show story**.
- The phone app is also covered when it leaves the screen and when it starts, and then asks for the phone's fingerprint, face, PIN or pattern. On a phone without a screen lock the app does not open, and says how to set one. Screenshots and screen recordings are blocked while someone is logged in.

### "Someone needs help now"

The button is on every page, also without a login. Everything it shows, in both apps, comes from one file: `frontend/src/shared/safeguarding.json`. It has Kenya's national lines: 1195 (gender-based violence), 116 (children) and 999 (police). Before field use, call each to check it, add what the partner organisation has confirmed, set `"confirmed": true`, and rebuild both apps:

| Key | What it is |
|---|---|
| `contacts[].name`, `contacts[].note` | Who it is and when to call, in English (`en`) and Kiswahili (`sw`) |
| `contacts[].phone` | The number to call. Empty: the app says that it is not configured |
| `steps[]` | What to do first, in this order. Left out while empty |
| `confirmed` | While `false`, the app says that the partner organisation's own contact is missing |

### Offline use

If the server cannot be reached, a submitted narrative waits on the device. The phone app and the web app show how many are waiting, send them when the connection is back, and delete each copy once the server has confirmed it. Reviewers find it in the review queue afterwards.

| | Phone app | Web app |
|---|---|---|
| Where | One file per narrative in the app's private folder | IndexedDB |
| Encryption | AES-256-GCM, with a random key in the Keychain / Keystore | AES-256-GCM and RSA-OAEP. The private key is protected by the login password |
| Sent automatically | On reconnect, when the app is opened, and every minute | The same, for narratives saved since the page was opened. For older ones the app asks for the password once |

- Log in once while online first. After that, both apps also open offline. The web app keeps all pages your role can open, right after the login; it needs `https://` (or `localhost`) for that, and does not do it while developing.
- **What needs the server:** reading and reviewing stories, reports, users, translating and speech to text. Stories are never kept on the device for reading, and the AI models are too large for a phone.
- **What needs the internet:** nothing, once the models are downloaded. On the server computer itself everything works without a connection. Other devices can use it over Wi-Fi without internet, but need an `https://` address there too.
- Only the user who recorded a narrative can send it. Logging out keeps what is waiting, still encrypted.
- Each narrative gets a random ID on the device, so sending it twice never stores it twice.
- **Withdrawn consent always wins.** The server refuses an ID whose consent was withdrawn (`410`), and the app then deletes its copy. Someone who withdraws consent before the narrative was sent only needs **Delete** in the list; if it may already have arrived, withdraw it in the archive too.
- If the server refuses a narrative, it stays in the list with the reason until you delete it or send it again.
- Clearing the browser's data, or uninstalling the phone app, deletes what is waiting.

### Translating the interface

The web app's texts are in `frontend/src/shared/messages/`: `en.ts`, `sw.ts` and `maa.ts`. The language is remembered in the browser. The server always receives the English form values, so records stay comparable. Both apps use the same files.

- **Kiswahili** (`sw.ts`) is complete but was drafted by the developers. A Kiswahili speaker should check it, above all the texts about consent and withdrawal.
- **Maa** (`maa.ts`) has only short menu labels, and no Maa speaker has checked them. The app says so while Maa is selected and shows Kiswahili for everything else. Texts about consent, withdrawal or deleting must not be added before a Maa speaker has written or confirmed them; a test enforces this. Change that test together with the confirmed texts.

---

## 3. Architecture

- **Entry point:** Caddy. On a server it is the only container with public ports (80 and 443). It serves the web app and `/api` on one HTTPS address.
- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, Lucide icons.
- **Mobile:** Expo app in `mobile/`; see [mobile/README.md](mobile/README.md).
- **Backend:** FastAPI (Python 3.12), Pydantic v2, Uvicorn async ASGI server.
- **NLP engine:** Multilingual classification with domain-specific morphological lexicons for English, Swahili and Maa.
- **Storage:** PostgreSQL 16 only. There is no fallback: if it cannot be reached the API does not start, and requests answer `503`.
  - `narratives` — age band, gender, sub-county, organisation, date, and where the record came from (`origin`).
  - `narrative_contents` — the text and its analysis. PostgreSQL refuses one without the other.
  - `consent_events` — when consent was given or withdrawn. Rows are only ever added, are signed, and stay after a narrative is deleted.
  - `organizations`, `users`, `refresh_tokens` — accounts. Passwords are stored as Argon2id hashes and refresh tokens as SHA-256 hashes.
  - `jobs` — translations and transcriptions that are waiting or running, and results of the last hour. See [Background jobs](#background-jobs).
  - `lexicon_terms` — terms that admins added to the built-in lexicon.
  - `audit_logs` — who did what and when, without narrative text. Rows are only ever added.
  - Records with `origin` `field` or `unverified` appear in the app. `generated_sample` and `automated_test` records are left out unless a request adds `include_synthetic=true`. Accuracy figures use `field` records only.
- **Worker:** `python -m app.worker` runs the AI models in a process of its own, with PostgreSQL as its queue.
- **Orchestration:** Docker Compose multi-container setup.

---

## 4. Project Structure

```
├── docker-compose.yml              # Caddy, Postgres, migrations, FastAPI, AI worker, Next.js
├── docker-compose.dev.yml          # Local development: opens ports 3000, 8000 and 5433 on 127.0.0.1
├── Caddyfile                       # HTTPS, routing, security headers, upload limits
├── run-dev.sh                      # Local launcher (Postgres, API, worker and web app)
├── scripts/                        # Backup, demo data, translation from the command line
├── .env.example                    # Environment template (copy to .env)
├── .env                            # Local secrets — gitignored, never commit
├── README.md                       # This file
├── DESIGN.md                       # UI/UX design specification
├── harmful-practice-nlp-tool.md    # NLP tool documentation
├── backend/
│   ├── app/
│   │   ├── main.py                 # FastAPI app, CORS, lifespan, legacy routes
│   │   ├── config.py               # Settings
│   │   ├── security.py             # Passwords, tokens and the role table (ACCESS)
│   │   ├── accounts.py             # Users, sessions and the audit log
│   │   ├── jobs.py                 # The job queue
│   │   ├── worker.py               # Runs the jobs: python -m app.worker
│   │   ├── database.py             # PostgreSQL connection pool and queries
│   │   ├── setup_database.py       # Creates the database, app role and tables
│   │   ├── migrations/             # Alembic migrations (plain SQL)
│   │   ├── schemas.py              # Pydantic models for submissions and responses
│   │   ├── nlp/
│   │   │   ├── lexicon.py          # English, Swahili & Maa cultural markers and vocabulary
│   │   │   ├── everyday_use.py     # "Cutting trees" and the like, which are not signs of FGM
│   │   │   ├── classifier.py       # Trilingual classification & stance engine
│   │   │   └── corpus_generator.py # Synthetic corpus generation
│   │   └── routers/
│   │       ├── auth.py             # Login, sessions, users
│   │       ├── narratives.py       # Submit, list, batch import, validation, signals
│   │       ├── reviews.py          # Review queue and reviews
│   │       ├── filters.py          # Filters shared by the list and the export
│   │       ├── export.py           # CSV / JSON export
│   │       ├── stats.py            # Aggregated corpus statistics
│   │       ├── ethics.py           # Consent audit ledger and withdrawal
│   │       ├── jobs_router.py      # Start and read background jobs
│   │       └── lexicon_router.py   # Cultural & dialect lexicon access
│   ├── scripts/                    # First admin, backup, import from the old files, rollback
│   ├── tests/                      # Run on a separate kingabinti_test database
│   ├── Dockerfile
│   ├── requirements.in         # Direct dependencies, and how to upgrade them
│   ├── requirements.txt        # Exact versions of all packages, made from requirements.in
│   └── requirements-dev.txt    # The same plus pytest
├── mobile/                         # Expo app (Android, iOS)
└── frontend/
    ├── src/
    │   ├── proxy.ts                # Sends visitors without a session to /login
    │   ├── app/                    # One folder per page, see "Pages" above
    │   ├── components/             # AppShell, AuthGate, AccountMenu, forms
    │   ├── lib/                    # Session, page access, offline storage, texts (messages/), analysis helpers
    │   └── shared/                 # API client, outbox, types and roles, also used by mobile/
    ├── Dockerfile
    ├── package.json
    └── tsconfig.json
```

---

## 5. API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/narratives/submit` (alias: `/submit`) | Consent-gated narrative submission and NLP analysis. With a `narrative_id` (random UUID) it can be repeated safely: `201` when stored, `200` with `"status": "existing"` if it already was, `410` if its consent was withdrawn, `409` if the ID belongs to another narrative. `recorded_at` is for narratives sent later. `analysis` is `null` for field workers and reviewers |
| `GET` | `/api/narratives` | One page of narratives, newest first. Filter with `language`, `sub_county`, `category` and `search` (text or ID); page with `limit` (50, at most 200) and `offset`. Fewer than `limit` means there are no more. For field workers the analysis fields are `null` and `category` is refused (`403`). For reviewers these fields and the recorded `label` are `null` until the narrative has a review, and `category` and `label` find only reviewed ones |
| `POST` | `/api/narratives/batch-import` | Bulk import of annotated records for validation |
| `GET` | `/api/narratives/validation-report` | Agreement metrics (Cohen's Kappa, Macro F1, confusion matrix) |
| `GET` | `/api/narratives/lexicon-evaluation` | Scores the current keyword lexicon against human labels of field narratives, overall and in `groups` (2–10) to show the variation. No model is trained, so this is not cross-validation |
| `GET` | `/api/narratives/geographic-heatmap` | What reviewers found, counted per sub-county. No risk level |
| `GET` | `/api/reviews/queue` | Stories to review, oldest first, without the app's guess. `state=flagged` for those set aside. The user's own recordings are only counted, in `own` |
| `POST` | `/api/reviews/{narrative_id}` | Save a review (`label`, `stance`, `notes`, `version`) and get the app's guess. 409 if someone else was faster, 403 for the user's own recording |
| `GET` | `/api/export` (alias: `/export`) | `format=csv` or `format=json`, with the same filters as `GET /api/narratives`. CSV has no story text unless `include_text=true` |
| `GET` | `/api/export/count` | How many stories such an export contains |
| `GET` | `/api/stats` | Aggregated corpus statistics (languages, categories, sub-counties, signals per sub-county, consent status). Categories, stances and signals are empty for field workers |
| `GET` | `/api/ethics/audit-ledger` | Read-only ledger of consent records, a page at a time with `limit` and `offset` (coordinators and admins) |
| `GET` | `/api/ethics/ledger-check` | Checks the signatures of the consent log (coordinators and admins) |
| `POST` | `/api/ethics/withdraw-consent/{narrative_id}` | Withdraw consent and delete the associated narrative. Coordinators and admins for their organization, field workers for their own narratives (`404` if the ID is unknown, `503` if it could not be deleted) |
| `GET` | `/api/lexicon` | Cultural and dialect lexicon used by the classifier |
| `POST` | `/api/lexicon/term` | Add a term (admins). Stored in PostgreSQL and used for every later analysis, in all organizations |
| `GET` | `/api/translate/status` | Whether English→Maasai translation is available (deps/weights) |
| `POST` | `/api/jobs/translate`, `/translate/batch`, `/transcribe`, `/classify` | Start a background job; answers `202` with its `id` |
| `GET` | `/api/jobs/{id}` | Status (`queued`, `running`, `completed`, `failed`) and result of one of your own jobs |
| `POST` | `/api/auth/login`, `/refresh`, `/logout` | Start, renew and end a session. The web gets HttpOnly cookies; other clients send `Authorization: Bearer <access_token>` |
| `GET` / `POST` | `/api/auth/me`, `/api/auth/change-password` | The logged-in user |
| `GET` / `POST` / `PATCH` | `/api/auth/users`, `/api/auth/users/{id}` | List (a page at a time with `limit` and `offset`), add and change users of the admin's organization |
| `GET` | `/api/health` (alias: `/health`) | The process is running (no database check) |
| `GET` | `/api/health/ready` | The database answers too (`503` if not) |

### Limits and errors
Languages, age bands, genders, sub-counties and labels must be one of the values in
`backend/app/schemas.py` (mirrored in `frontend/src/shared/domain.ts`); "Not sure" is stored as a mark next to
the analysis until a migration adds it to the `label` column (see `_LABEL` in `database.py`). Anything else, blank text or
text over the limit gets `422`. Narratives can have 10,000 characters, translations 2,000, audio
25 MB and 10 minutes, and other request bodies 10 MB (`413` above that). If stored data cannot be
read, the API answers `503`, never an empty list.

Translation and transcription run in the worker, one job at a time; further ones wait their turn. In CSV
exports, text that a spreadsheet would run as a formula (starting with `=`, `+`, `-` or `@`) gets a
leading apostrophe. The JSON export has the text unchanged.

Every reply says `Cache-Control: no-store`, so that no browser or proxy keeps a story.

### Background jobs
On a CPU a translation can take minutes, longer than phones and proxies keep a request open. So the
web and mobile apps start a job and ask for it until it is done. There is no other way to translate or
transcribe, so only the worker ever holds a model. After 15 minutes without a job (`MODEL_IDLE_MINUTES`,
`0` for never) it unloads its models, which frees up to about 2 GB; the next job loads what it needs
again, which takes some seconds. With less than 2.5 GB of free memory it also never holds translation
and speech models at the same time.

The worker takes one job at a time with `FOR UPDATE SKIP LOCKED`, so more workers can run side by
side; each needs memory for its own models. A failed job is tried again after 10 and 20 seconds. If a
worker dies, another one takes its job over after two minutes. `SIGTERM` lets the current job finish.

Payloads can hold what a narrator said. A recording or text is deleted as soon as its job ends, and the
job with its result an hour later. `classify` jobs (not for field workers, and for reviewers only once the narrative
has a review, else `409`) analyse a stored narrative with the current lexicon
and leave the stored analysis unchanged. Each user can have five unfinished jobs (`429` above that).

### Logins, roles and organizations
Every route needs a login except `/api/health`, `/api/health/ready` and the login, refresh and
logout routes. Which role may call what is listed in one table, `ACCESS` in
`backend/app/security.py`; a route that is not in it is refused. Users only reach narratives of their
own organization, and field workers only the ones they recorded.

| | Field worker | Reviewer | Coordinator | Admin |
|---|---|---|---|---|
| Record and read narratives | own only | yes | yes | yes |
| See the analysis | | after a review | yes | yes |
| Review stories, signals and accuracy | | yes | yes | yes |
| Withdraw consent | own only | | yes | yes |
| Export, consent ledger | | | yes | yes |
| Manage users | | | | yes |

Create the first admin, who can then add the others:

```bash
docker compose exec backend python -m scripts.create_admin       # on a server
(cd backend && venv/bin/python -m scripts.create_admin)          # local development
```

Users added by an admin get a temporary password that they must replace. Logins, failed logins,
reads, reviews, exports, withdrawals and user changes are recorded in `audit_logs`, without narrative
text, passwords or tokens. For an export the log also has its format, filters and number of stories,
but only that a search was used, not the words. Sample data can only be generated in development.

### Consent enforcement
Submissions lacking explicit informed consent are rejected with HTTP 400:
```json
{
  "detail": "Informed consent is mandatory. No narrative can be stored or analysed without narrator consent."
}
```

---

## 6. Getting Started / Installation

### Configuration (required — secrets are never committed)

Database credentials are **not** stored in the repo. Create a local `.env` from the
template and generate a strong password:

```bash
cp .env.example .env
# then set POSTGRES_PASSWORD, POSTGRES_APP_PASSWORD, JWT_SECRET_KEY and CONSENT_SIGNING_KEY in .env,
# each generated with:
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

`.env` is gitignored. Compose refuses to start if any of them is unset. Set them before the
first start: PostgreSQL keeps the owner password it was first given. The API uses only the limited
`POSTGRES_APP_USER`, which can add, read and withdraw narratives but not change tables or edit the
consent log.

> **If a credential was previously committed, rotate it.** Removing it from the
> working tree is not enough — the old value stays readable in every clone and
> fork until history is rewritten and force-pushed:

```bash
pip install git-filter-repo
# Replace the literal old password with REDACTED across all of history.
# (Do not paste the real value into this file — add it locally instead.)
git filter-repo --replace-text <(printf 'YOUR_OLD_PASSWORD==>REDACTED\n')
git push --force --all origin
```

Then delete/revoke the old credential wherever else it was used.

### Option A: Docker Compose on a server (HTTPS)

1. Point the DNS record of your domain at the server, and open ports 80 and 443. Nothing else on the
   server may use them (check with `sudo ss -ltnp '( sport = :80 or sport = :443 )'`).
2. Set `DOMAIN` in `.env`, e.g. `DOMAIN=kingabinti.example.org`. Leave `CORS_ORIGINS` and
   `AUTH_COOKIE_SECURE` empty: the defaults are `https://DOMAIN` and HTTPS-only cookies.
3. Start it, then create the first admin:

```bash
mkdir -p backend/models   # before Docker creates it as root: the API runs as user 1000
docker compose up --build -d
docker compose exec backend python -m scripts.create_admin
```

This starts PostgreSQL, applies the migrations, then starts the API, the worker, the web app and Caddy. Caddy gets
and renews the Let's Encrypt certificate and redirects HTTP to HTTPS. Keep the `caddy_data` volume: it
holds the certificates. With `DOMAIN=localhost`, Caddy uses its own certificate, which browsers warn
about. If your user ID on the server is not 1000 (`id -u`), also run
`sudo chown -R 1000 backend/models`, or model downloads fail.

If the database already holds narratives, [back it up](#11-backups-and-moving-from-the-old-files)
before starting a version with new migrations.

### Option B: Local development (HTTP, this computer only)

Start PostgreSQL (in Docker, on `127.0.0.1:5433`), the API, the worker and the web app with the bundled launcher:

```bash
./run-dev.sh
```

Or start them manually:

**0. PostgreSQL and its tables** (repeat `setup_database` after pulling new migrations):
```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --wait db-postgres
(cd backend && venv/bin/python -m app.setup_database)
```

**1. Backend (FastAPI):**
```bash
# APP_ENV=development shows /docs and allows login cookies over plain HTTP. Never set it on a server.
APP_ENV=development PYTHONPATH=.:backend backend/venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```

**2. Worker** (for translations and transcriptions):
```bash
(cd backend && venv/bin/python -m app.worker)
```

**3. Frontend (Next.js):**
```bash
cd frontend
npm install
npm run dev
```

To run everything in containers instead, with ports 3000 and 8000 on this computer:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build db-postgres backend worker frontend
```

### Accessing the app in development

| What | Where |
|---|---|
| Web application | http://localhost:3000 (not `127.0.0.1`, which the API does not accept) |
| Backend API | http://localhost:8000 |
| Interactive API docs (Swagger) | http://localhost:8000/docs |
| Health check | http://localhost:8000/api/health/ready |

In development the web app calls the API at port 8000 of the same host. To use another address, set
`NEXT_PUBLIC_API_URL` when building the frontend and add the web address to `CORS_ORIGINS`. On a server
both share one address, and `/docs` is switched off.

### Demo data for trying out the app

`scripts/demo_data.py` adds made-up stories to a database of their own, `kingabinti_demo`. The app's
own database is never opened, so demo stories cannot reach real counts, exports, consent records or
backups. PostgreSQL must be running (step 0 above, or an earlier `./run-dev.sh`).

```bash
python3 scripts/demo_data.py seed              # add the demo data; prints demo logins and a password
./run-dev.sh --demo                            # start the app on the demo database

python3 scripts/demo_data.py clear --dry-run   # show what would be deleted
python3 scripts/demo_data.py clear             # delete all of it; prints the counts before and after
```

Stop a running `./run-dev.sh` first; without `--demo` it uses the app's own database again.

What `seed` adds:

- 26 stories in English, Kiswahili and Maa from 10 sub-counties, and one from Narok East that was
  withdrawn. Narok North and Kajiado Central have enough reviewed stories for the map; the other
  sub-counties show "Too few stories".
- 17 reviewed stories, 13 of them by both demo reviewers, who differ on one. The other 9 stories wait in
  the review queue. One was recorded by a demo reviewer and one by the demo coordinator, who cannot
  review their own.
- Six users: two field workers, two reviewers, a coordinator and an admin. Every `seed` gives them a new
  password.

Everything belongs to the organization "DEMO – made-up data". Each story starts with "DEMO", and the
web app shows a bar saying that the data is made up. In that database they are stored as field
stories, because the pages leave out generated samples. The Maa sentences are the app's own samples,
which no Maa speaker has checked.

Running `seed` again adds only what is missing. `clear` deletes everything of the demo organization,
including what you recorded or reviewed as a demo user, and nothing else.

Both commands accept `--database NAME`, but only names ending in `_demo` or `_test`. The app's own
database is refused on purpose: the consent log is signed as a chain, so demo events in it could not
be deleted later without the log of real consents counting as altered.

### Training a topic model

The app comes with keywords only. Once enough stories have been reviewed, `backend/scripts/topic_model.py`
can train a model (AfroXLMR by default) that suggests the topic instead. The keywords still mark the words
and suggest the stance, and take over if the model is missing, fails, or gets a story that is too long.

Before you start: the ethics approval must cover training. The download contains full stories, and a
trained model can repeat words from them, so keep both on encrypted disks, never put them into Git or
into a cloud service that the approval does not name, and delete the download afterwards.

1. On the Stories page, download the full text (JSON) as a coordinator or admin.
2. Count what can be used. Only field stories with a reviewer's topic count, never demo data or samples:
   ```bash
   cd backend
   venv/bin/python -m scripts.topic_model check stories-with-text.json --holdout-org "Name of the CBO"
   ```
   Stories of a `--holdout-org` are kept for the external test and never learned from. Write the
   organisation exactly as in the stories, and use the same names in every step.
3. Train on a computer with a GPU (needs its own build of PyTorch; downloads about 1.1 GB):
   ```bash
   venv/bin/python -m scripts.topic_model train stories-with-text.json --holdout-org "Name of the CBO"
   ```
   This prints macro F1, Cohen's Kappa and the measured tokens per second for the model, next to the
   keywords on the same stories, and saves them in `report.json`.
   With few stories, also run `crossvalidate` instead of `train`, with the same options. It divides the
   stories into 5 folds (`--folds`) with a similar mix of topics and languages, trains 5 models, and tests
   each story once with a model that has not seen it. It takes about 5 times as long, never uses the
   `--holdout-org`, prints the average and the spread, and saves no model.
4. Copy `backend/models/topic-classifier` to the server, set `TOPIC_CLASSIFIER=model` in `.env` and restart.
   The app refuses a model that was not better than the keywords.

`train` needs at least 20 stories per topic to learn from; that is only the least that runs, not enough for
a good model. AfroXLMR knows Swahili and English but not Maa, so look at the figures for each language.
No model has been trained yet, so there are no results to report.

### Speech to text

`STT_MODEL` in `.env` chooses the model for English and Kiswahili recordings:

| | `whisper-small` (default) | `paza-whisper-turbo` |
|---|---|---|
| Made for | about 100 languages | Kenyan languages; Kiswahili included, English not measured |
| On disk | 0.5 GB, downloaded on first use | 0.8 GB, prepared once (below) |
| Licence | MIT | MIT; Microsoft advises more testing before real use |

Measured with `scripts/compare_stt_sw.py` on 25 December 2026, on a laptop without a GPU (i5-4200U, 8 GB)
and five public Kiswahili clips of read sentences (FLEURS). That is a small sample, so test your own too:

| | `whisper-small` | `paza-whisper-turbo` |
|---|---|---|
| Wrong words (WER) | 70 % | 29 % |
| Work per second of recording | 0.3 s | 2.0 s |
| Peak memory | 0.7 GB | 1.6 GB |

Either way, someone has to check every transcript against what was said.

The defaults (listed in `.env.example`) are INT8 with 2 threads (4 were slower), one beam, and only the
recorded part of Whisper's 30-second window, which saved a sixth to two fifths of the time on 13 clips
without adding mistakes. Skipping silence (`STT_VAD`) did not speed up short clips, but took a recording
with long pauses from 50 to 18 seconds. If it cuts off quiet speech, set `STT_VAD=false`.

Maa is refused with status 400, whatever the model: Paza still gets about 73 % of Maa words wrong in
Microsoft's own test.

Prepare Paza once. This downloads 3.2 GB, needs 5 GB of free disk space and 2.5 GB of free memory, and
deletes everything but the small copy at the end. If it stops halfway, run it again:

```bash
(cd backend && venv/bin/python -m scripts.get_paza)
```

Then compare both on about 20 Kiswahili recordings. Use only made-up ones, or ones whose speakers agreed
to this test. Put them (`.wav`, `.mp3` or `.m4a`) into `stt-clips/`, which git ignores, each with a text
file of the same name that says what was really said:

```bash
backend/venv/bin/python scripts/compare_stt_sw.py stt-clips
```

It reports the share of wrong words (WER), the time and the memory of each model. The models run one after
the other, never together. To switch, set `STT_MODEL=paza-whisper-turbo` in `.env` and restart the API and
the worker. Delete the recordings afterwards.

---

## 7. English → Maasai Translation (optional)

Kinga Binti can translate English text into Maa using a community-trained adapter:

- **Base model:** `facebook/nllb-200-distilled-600M`
- **Adapter:** [`KnoxDevelopers/English-to-Maasai-language-translation-LoRA`](https://huggingface.co/KnoxDevelopers/English-to-Maasai-language-translation-LoRA) — a PEFT LoRA (r=16, α=32), licence **cc-by-nc-4.0 (non-commercial)**

### Enabling it

The translation stack is optional and **lazy**: the API boots fine without it, and
the model is only downloaded on the first translate request.

```bash
backend/venv/bin/pip install -r backend/requirements.txt
```

Then log in and open `/translate`. The page says whether translation is available, which does not
download anything.

A CLI is also available for quick checks:

```bash
PYTHONPATH=backend/site-packages:. python3 scripts/translate_cli.py --status
PYTHONPATH=backend/site-packages:. python3 scripts/translate_cli.py "Hello, how are you?"
```

### Hardware expectations

The first request downloads **~3.5 GB** (base model + adapter) and takes minutes.
Inference runs on CPU here, at roughly a few seconds per sentence, so it
runs in the [worker](#background-jobs). The worker must be running for `/translate` to work.

On this machine (7.7 GB RAM, no GPU) reduce memory pressure with:

```bash
# in .env — roughly halves RAM use vs float32
TRANSLATION_DTYPE=bfloat16
```

Useful knobs: `TRANSLATOR_ENABLED`, `TRANSLATION_SRC_LANG`, `TRANSLATION_TGT_LANG`,
`TRANSLATION_MAX_NEW_TOKENS`, `TRANSLATION_CACHE_DIR` (default `backend/models/`,
gitignored).

### A faster engine

`TRANSLATION_ENGINE=ctranslate2` in `.env` runs small INT8 copies of the same models, without PyTorch.
Measured on 25 December 2026 on a laptop without a GPU (i5-4200U, 8 GB), six sentences each way:

| | `pytorch` (default), 1 thread | `ctranslate2`, 2 threads |
|---|---|---|
| English → Kiswahili | 4.3 s per sentence | 1.3 s |
| Kiswahili → English | 4.0 s | 1.3 s |
| English → Maa | 6.1 s | 2.0 s |
| Peak memory | 3.7 GB | 2.3 GB, or 1.4 GB until something is translated into Maa |

For PyTorch, two threads were about 10 % faster than one, four were slower, and four beams took almost
three times as long.

**The translations are not the same.** Between English and Kiswahili, the words often differ, but on 15
public sentence pairs the measured quality was equal (chrF 57 and 59 into Kiswahili, 63 and 62 into
English). Into Maa, all six sentences came out differently: the model hardly prefers one word over
the next, so the rounding of INT8 is enough to change its choice. So a Maa speaker has to compare them
before you switch. Give them [the review sheet](docs/maa-review/review-sheet.md), and keep
[the key](docs/maa-review/key.md) until they have finished.

To switch, make the copies once. This downloads nothing, takes about two minutes, 1.5 GB of disk space
and 3.5 GB of free memory. Then set `TRANSLATION_ENGINE=ctranslate2` and restart the API and the worker.
To go back, remove the line and restart them:

```bash
(cd backend && venv/bin/python -m scripts.get_fast_translator)
```

### The `mas_Latn` token

NLLB-200 does not know Maa. The adapter's own tokenizer adds `mas_Latn` as token 256204, so the app
registers it under that number. The files show, however, that the adapter was not trained with it: the
new token started as a copy of `luo_Latn` (Dholuo), and its trained weights are still identical to
those of `luo_Latn`, while `<unk>` was used in its place. Starting the output with `mas_Latn` would
therefore ask for Dholuo.

The app keeps starting Maa output with `<unk>`, as before. `none` leaves the language code out, which is
closest to the training. Which one gives the best Maa has not been tested. On a computer with 6 GB of
free memory, let a Maa speaker compare them, then set `TRANSLATION_MAA_START` in `.env`:

```bash
(cd backend && venv/bin/python -m scripts.compare_maa_start "Girls have the right to go to school.")
```

### Accuracy caveat — read before relying on output

> **Known mistake: cutting becomes a haircut.** With both engines, "anayemkeketa msichana" (who cuts a
> girl) became "who cut the girl's hair" in English. Always compare Kiswahili → English drafts about
> ukeketaji, kukeketa or tohara with the Kiswahili. The other way round, "anyone who cuts a girl" became
> "anayepiga msichana" (who hits a girl) with PyTorch, so compare English → Kiswahili drafts about cutting
> with the English too. The Translate page warns of both.

The adapter was fine-tuned on a small parallel corpus. Reported metrics are
**sacreBLEU 7.23** and **chrF++ 36.48**. In practice it captures the meaning and
root vocabulary but varies in spelling and word forms from standard orthography.
Direction is **English → Maasai only** (there is no Maa → English adapter here).

Treat output as a drafting aid and have a Maa speaker review it before any
community-facing use. Given the cc-by-nc-4.0 licence, it must not be used in
commercial products.

---

## 8. Running Tests

The backend tests need a running PostgreSQL (step 0 above). They create and empty their own
`kingabinti_test` database and never open the app's:

```bash
cd backend
venv/bin/pip install -r requirements-dev.txt   # once
venv/bin/python -m pytest tests
```

GitHub runs these tests on every push and pull request, along with the type checks, ESLint, the unit
tests and build of the web app, and the type check and Android bundle of the phone app. See
`.github/workflows/ci.yml`. It uses a temporary database, no secrets, and downloads no models.

**Known `npm audit` findings (25 December 2026).** The web app has none in the packages it ships. Two
high ones are left in the test tools: `parse5`, through `jsdom` 20. A crafted page could freeze the
tests, which only read this repository's own pages. The fix is `jsdom` 31, eleven major versions
later, so do not run `npm audit fix --force`; upgrade it separately and check all web tests. For the
phone app, see [its README](mobile/README.md).

The test of the complete backup and restore starts PostgreSQL containers of its own, so it runs only
on request (and on GitHub): `RUN_BACKUP_TESTS=1 venv/bin/python -m pytest tests/test_backup.py`.

### Translation tests

```bash
(cd backend && venv/bin/python -m pytest tests/test_translate.py)
```

These verify routing, the graceful `503` when `torch`/`transformers`/`peft` are
absent, request validation, and the response contract — all **without**
downloading the model. To exercise a real translation (requires the ~3.5 GB
weights cached locally), opt in explicitly:

```bash
(cd backend && RUN_MODEL_TESTS=1 venv/bin/python -m pytest tests/test_translate.py)
```

---

## 9. Tech Stack

| Layer | Technology | Version |
|---|---|---|
| Frontend framework | Next.js | 16.x |
| UI library | React | 19.x |
| Language | TypeScript | 5.x |
| Styling | Tailwind CSS | 4.x |
| Icons | Lucide React | 0.575.x |
| Backend framework | FastAPI | 0.110.x |
| ASGI server | Uvicorn | 0.28.x |
| Data validation | Pydantic | 2.6.x |
| Python runtime | Python | 3.12 |
| NLP / ML | transformers, torch | 4.38.x / 2.2.x |
| Translation adapter | PEFT (LoRA) | 0.19.x |
| Database | PostgreSQL | 16 |
| Database driver / migrations | psycopg, Alembic | 3.x / 1.x |
| Passwords / tokens | argon2-cffi, PyJWT | |
| HTTPS | Caddy | 2.x |
| Container orchestration | Docker Compose | 2.x |

---

## 10. Security & Consent

- **Ethical model.** [docs/ethical-model.md](docs/ethical-model.md) is a draft on consent, data sovereignty and trust. It lists what the app enforces, what people must do, and what is still to be decided before field use.
- **Consent is mandatory.** No narrative is stored or analysed without `consent_given: true`.
- **Pseudonymisation.** Narrative text is separated from metadata; records receive a pseudonymised token (`KB-NAR-XXXXXXXX`).
- **Consent ledger.** At `/ethics`, coordinators and admins see what the consent log says about each narrative of their organization: recorded at submission, stated in the old files, withdrawn, or nothing. It does not claim legal compliance, or that anyone checked the consent independently.
- **Signed consent log.** Each event is signed when it is written (HMAC-SHA256 with `CONSENT_SIGNING_KEY`), and each signature includes the one before it. **Check the log** on that page, or `python -m scripts.check_consent_log` in `backend/`, shows whether an event was changed, added or removed.
  - Keep a copy of the key apart from the database backups, and never change it: events signed with another key can no longer be checked. Whoever has both the key and the database can rewrite the log.
  - A check cannot see that the *newest* events are missing. Note the last signature that the script prints somewhere outside the server, and compare it later.
  - Events from before migration `0005` stay unsigned. The first signature covers them, so later changes to them are noticed, but earlier ones are not.
- **Right to be forgotten.** Consent can be withdrawn via `/api/ethics/withdraw-consent/{narrative_id}`, which deletes the narrative, its details and its text together, and keeps only a random ID and the organization and the times consent was given and withdrawn. Database backups still contain the narrative until they are deleted; see [Backups](#11-backups-and-moving-from-the-old-files).
- **Logins.** Access tokens last 15 minutes and refresh tokens 14 days; a login ends after 30 days at the latest (`SESSION_MAX_DAYS`). Passwords need 12 characters and may not be common ones or contain little more than the user's name or email. The web keeps them in HttpOnly cookies, the phone app in the system's secure storage. Logging out, deactivating a user or changing a role takes effect at once.
- **Network binding.** On a server only Caddy has open ports, and all traffic uses HTTPS. `docker-compose.dev.yml` opens PostgreSQL, the API and the web app over plain HTTP on `127.0.0.1` only; do not use it on a server.
- **Secrets.** `.env` is gitignored. Rotate any credential that was previously committed.

---

## 11. Backups and moving from the old files

### Backups

`scripts/backup.py` makes encrypted backups (AES-256, through gpg). It needs only Python, Docker and
gpg on the server, only reads the database, and never writes narratives to the disk unencrypted. Each
backup has the database, the list of withdrawn consents, and fingerprints to compare a restored copy
with.

**Set it up once**, as the user who runs Docker, from the root of the repository:
```bash
# 1. A passphrase. Also save it in a password manager: without it, the backups are useless.
install -d -m 700 ~/.config/kinga-binti
(umask 077; python3 -c "import secrets; print(secrets.token_urlsafe(32))" > ~/.config/kinga-binti/backup-passphrase)

# 2. Try it.
python3 scripts/backup.py create
python3 scripts/backup.py restore-test

# 3. Every night at 02:00, and a restore test every Sunday at 03:00.
mkdir -p ~/.config/systemd/user
for unit in scripts/systemd/*; do
  sed "s|@REPO@|$PWD|" "$unit" > ~/.config/systemd/user/"$(basename "$unit")"
done
systemctl --user daemon-reload
systemctl --user enable --now kinga-binti-backup.timer kinga-binti-restore-test.timer
sudo loginctl enable-linger "$USER"   # also run while nobody is logged in
```

Without systemd, use `crontab -e` instead of step 3:
```cron
0 2 * * * python3 /path/to/Kinga_Binti/scripts/backup.py create >> $HOME/kinga-binti-backup.log 2>&1
0 3 * * 0 python3 /path/to/Kinga_Binti/scripts/backup.py restore-test >> $HOME/kinga-binti-backup.log 2>&1
```

**Check on it.** Nobody is told when a backup fails, so look regularly:
```bash
systemctl --user list-timers 'kinga-binti-*'
systemctl --user --failed
journalctl --user -u kinga-binti-backup -u kinga-binti-restore-test --since "8 days ago"
python3 scripts/backup.py list
```

- **Where:** `~/kinga-binti-backups/nightly`. Copy that folder to another computer or a disk that is kept elsewhere: backups on the same disk are lost with it.
- **Keep apart from the backups:** the passphrase, and `CONSENT_SIGNING_KEY` from `.env`, which is needed to check the consent log after a restore.
- **How long:** 30 days, but always at least the newest 7. Old ones are deleted only after a new one was completed. A withdrawn narrative therefore stays in encrypted backups for up to 30 days, or longer if new backups fail; tell narrators so. This does not cover copies that you make elsewhere.
- **Other settings** (`BACKUP_DIR`, `BACKUP_KEEP_DAYS`, `BACKUP_KEEP_MIN`, ...) are listed in `scripts/backup.py`. For the timers, put them into `~/.config/kinga-binti/backup.env`. The script does not read `.env`, so if you changed `POSTGRES_DB`, `POSTGRES_USER` or `POSTGRES_APP_USER` there, set them here as well.

### Restoring a backup

An older backup still has narratives whose consent was withdrawn later. **Reapply the withdrawals
before anyone uses the restored data.** The backup goes into a new database, so the current one stays
as it is until the last step.

```bash
# 1. Stop what uses the database: Ctrl+C in ./run-dev.sh, or
docker compose stop backend worker

# 2. If the current database still answers, make one more backup, so that the latest withdrawals are
#    known. Withdrawals made after the last backup are lost otherwise, and have to be repeated by hand.
python3 scripts/backup.py create

# 3. Restore the one you need. On a new server, first start PostgreSQL and create the app's role:
#    docker compose up -d db-postgres && docker compose run --rm migrate
python3 scripts/backup.py list
python3 scripts/backup.py restore --backup backup-YYYYMMDDTHHMMSSZ --database narratives_restored

# 4. Update its tables if the backup is older than the app, then reapply the withdrawals.
#    With Docker Compose:
docker compose run --rm --no-deps migrate python -m app.setup_database --database narratives_restored
python3 scripts/backup.py withdrawals | docker compose run --rm --no-deps -T backend \
  python -m scripts.withdrawals apply /dev/stdin --database narratives_restored
docker compose run --rm --no-deps backend python -m scripts.check_consent_log --database narratives_restored
#    Or on a computer with backend/venv:
(cd backend && venv/bin/python -m app.setup_database --database narratives_restored)
python3 scripts/backup.py withdrawals | (cd backend && venv/bin/python -m scripts.withdrawals \
  apply /dev/stdin --database narratives_restored)
(cd backend && venv/bin/python -m scripts.check_consent_log --database narratives_restored)

# 5. Only if everything worked: swap the two databases, and start the app again.
docker exec -i kingabinti_postgres psql -v ON_ERROR_STOP=1 -U kingabinti_admin -d postgres <<'SQL'
ALTER DATABASE narratives_meta RENAME TO narratives_before_restore;
ALTER DATABASE narratives_restored RENAME TO narratives_meta;
SQL
```

`narratives_before_restore` still holds withdrawn and current narratives. Delete it
(`DROP DATABASE narratives_before_restore;`) as soon as the restored one is confirmed to be right.

### Moving from the old files

Run these from `backend/`, with `venv/bin/python`. Keep the files outside the repo.

**Import the old SQLite and JSON files** (once, with the backend stopped):
```bash
python -m scripts.backup_legacy --output-dir ~/kinga-binti-backups   # encrypted, and restore-tested
# Decrypt that backup into a private folder and use the copies:
python -m app.setup_database --database narratives_dryrun
python -m scripts.migrate_legacy --sqlite COPY.db --json COPY.json \
  --database narratives_dryrun --report report.json                  # changes nothing
# Only after the report has been reviewed:
python -m scripts.migrate_legacy --sqlite COPY.db --json COPY.json \
  --database narratives_meta --apply --approved-report report.json
```

**Go back to the old files:** `python -m scripts.export_to_legacy` builds them from the backup,
without withdrawn narratives and with everything recorded since. Run the earlier version of the code
(commit `427338c`) on the result.

# Kinga-Binti
