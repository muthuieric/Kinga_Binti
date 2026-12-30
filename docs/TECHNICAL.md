# Kinga Binti: technical guide

How the app works inside, how its parts are connected, and how to deploy it. For what the app does and how
to use it, read the [README](../README.md) first.

**State: 30 December 2026.** Prototype. The topic is suggested by keywords; no AI model for it has been trained yet.

## Contents

1. [The system in one picture](#1-the-system-in-one-picture)
2. [How a story is stored](#2-how-a-story-is-stored)
3. [Working offline](#3-working-offline)
4. [Analysing a story](#4-analysing-a-story)
5. [Reviewing](#5-reviewing)
6. [Translation and speech](#6-translation-and-speech)
7. [Login and permissions](#7-login-and-permissions)
8. [Consent and withdrawal](#8-consent-and-withdrawal)
9. [Database](#9-database)
10. [API](#10-api)
11. [Code layout and technology](#11-code-layout-and-technology)
12. [Settings](#12-settings)
13. [Deploying on a server](#13-deploying-on-a-server)
14. [Building the phone app](#14-building-the-phone-app)
15. [Running it for development](#15-running-it-for-development)
16. [Backups and restoring](#16-backups-and-restoring)
17. [Updating, checking and fixing](#17-updating-checking-and-fixing)
18. [Tests](#18-tests)
19. [Training a topic model](#19-training-a-topic-model)
20. [Setting up the AI models](#20-setting-up-the-ai-models)
21. [Known limits](#21-known-limits)
22. [Moving from the old files](#22-moving-from-the-old-files)

---

## 1. The system in one picture

```mermaid
flowchart TB
    web["Web app<br/>in the browser"]
    phone["Phone app<br/>Android, iOS"]
    subgraph server["Your server (Docker Compose)"]
        caddy["Caddy<br/>HTTPS, ports 80 and 443"]
        front["frontend<br/>Next.js, port 3000"]
        api["backend<br/>FastAPI, port 8000"]
        db[("PostgreSQL 16<br/>stories, users,<br/>consent log, job queue")]
        worker["worker<br/>translation and speech"]
        models[/"backend/models<br/>AI model files"/]
    end
    web -->|HTTPS| caddy
    phone -->|HTTPS| caddy
    caddy -->|pages| front
    caddy -->|/api| api
    api -->|SQL| db
    worker -->|takes jobs, saves results| db
    worker --- models
```

| Part | What it does | Reachable from outside |
|---|---|---|
| **Caddy** | Gets the HTTPS certificate, sends `/api/*` to the API and everything else to the web app, sets security headers and upload limits | Yes, the only one |
| **frontend** | Delivers the pages. It holds no stories and never talks to the database | Through Caddy |
| **backend** | Checks every request, analyses stories, reads and writes the database | Through Caddy |
| **worker** | Runs translation and speech recognition, one job at a time. It answers no requests | No |
| **PostgreSQL** | The only storage, and also the queue between the API and the worker | No |
| **migrate** | Runs once at every start: creates the app's database role and updates the tables | No |

Three rules explain most of the design:

- **One database.** A story, its details, its consent and its reviews are saved or deleted in a single step.
- **The API decides.** The apps hide what a role may not see, but the API also leaves it out of its replies.
- **Nothing leaves the server.** Stories and recordings are not sent to outside AI services. The internet is needed
  only to download the models, for certificates, and for updates.

### How the web app and the phone app share code

Both use `frontend/src/shared`: API calls, data types, form values, texts, the offline queue, colours and help
numbers. The phone app imports it as `@shared/*`, so the two folders must stay next to each other. Only what depends on
the device is separate, such as encrypted storage and the microphone. Both apps offer the same pages to each role, except
that stories can only be downloaded in the web app.

The look has one source for each part. Colours: `frontend/src/shared/palette.ts` (web and phone). Buttons, cards, headings and
green areas: the utilities in `frontend/src/styles.css`. Repeated pieces: `Logo`, `Eyebrow`, `IconTile`, `Steps` and `PageHead` in
`frontend/src/components`. Office address, email and phone number: `frontend/src/lib/site.ts`.

---

## 2. How a story is stored

```mermaid
sequenceDiagram
    autonumber
    actor F as Field worker
    participant A as Web or phone app
    participant B as API
    participant D as PostgreSQL
    F->>A: Reads the consent text aloud, taps Yes
    A->>A: Makes a random ID, keeps an encrypted draft
    F->>A: Writes or records the story, adds the details
    A->>B: POST /api/narratives/submit
    B->>B: Checks login, role, consent, age and field values
    B->>B: Looks for keywords
    B->>D: One transaction
    Note over B,D: narratives + narrative_contents<br/>+ signed consent event + audit entry
    D-->>B: Saved
    B-->>A: 201 and the ID
    A->>A: Deletes the draft
    A-->>F: Withdrawal code KB-NAR-1A2B3C4D
```

- **The app chooses the ID.** If the reply gets lost, the app sends the same story again and the API recognises it. So
  nothing is stored twice.
- **Consent is checked first.** Without `consent_given: true` the answer is `400`, and nothing is analysed or stored.
- **Under-18s are refused**, also in imports, until the rules are confirmed (`UNDER_18_CONFIRMED` in
  `backend/app/schemas.py` and `frontend/src/shared/domain.ts`, which must be changed together).
- **The analysis is returned to coordinators and admins only.** The narrator may be sitting next to the field worker.

| Reply | Meaning |
|---|---|
| `201` | Stored |
| `200`, `"status": "existing"` | This story was already stored |
| `400` | No consent, or the narrator is under 18 |
| `409` | The ID belongs to another story |
| `410` | Consent for this ID was withdrawn. It can never be stored again |
| `422` | A value is missing, unknown or too long |

---

## 3. Working offline

```mermaid
flowchart TD
    save["Save story"] --> try{"Server<br/>reachable?"}
    try -->|yes| sent["Stored on the server"]
    try -->|no| wait["Waits on the device,<br/>encrypted"]
    wait -->|connection is back| send{"Answer of<br/>the server"}
    send -->|"201 or 200"| del["Copy on the device deleted"]
    send -->|"410: consent withdrawn"| del
    send -->|no answer, login ended| wait
    send -->|refused, e.g. 422| problem["Stays in the list with the reason.<br/>The user sends it again or deletes it"]
```

| | Phone app | Web app |
|---|---|---|
| Where | One file per story in the app's private folder | IndexedDB in the browser |
| Text encrypted with | AES-256-GCM | AES-256-GCM, a new key for each story |
| Key protected by | Keychain or Keystore of the phone | RSA-OAEP (3072 bit). The private key is encrypted with a key made from the login password (PBKDF2, 600,000 rounds) |

A service worker (`frontend/public/sw.js`) keeps the empty pages, so the web app opens offline. It never keeps replies of
`/api`. When to send, and when to delete a copy, is decided in one shared file: `frontend/src/shared/outbox.ts`.

---

## 4. Analysing a story

```mermaid
flowchart TD
    text["Story text and language"] --> kw["Find words of the lexicon<br/>English, Swahili, Maa"]
    kw --> skip["Leave out everyday use,<br/>such as cutting trees"]
    skip --> score["Add up the weights<br/>for each topic"]
    score --> model{"Trained model<br/>switched on and usable?"}
    model -->|no, today's state| k["Topic from the keywords"]
    model -->|yes| m["Topic from the model"]
    k --> stance["Stance: needs review, speaks against,<br/>or neutral"]
    m --> stance
    stance --> people["A person decides"]
```

- **Lexicon.** 109 built-in terms: 50 English, 33 Swahili and 26 Maa, each with a meaning and a weight. They are in
  `backend/app/nlp/lexicon.py`. Admins can add terms, which are stored in the database.
- **Mixed languages.** Terms of the other languages count too, with 90 % of their weight.
- **Topic.** FGM, Child marriage, Other or None. The score is each topic's share of the total weight. It is not a probability of being right.
- **Stance.** Above a weight of 0.6 for words against the practice: "speaks against". Otherwise, words about FGM or child
  marriage lead to "needs review". The app never suggests that a narrator supports the practice, because keywords cannot tell a supporter
  from a survivor.
- **A trained model** can take over the topic later. It is used only if it was better than the keywords in its test, and
  the keywords step in if it fails or the story is longer than 512 tokens.

---

## 5. Reviewing

```mermaid
flowchart TD
    q["Waiting"] --> first["First answer,<br/>without the app's guess"]
    first --> role{"Role of the<br/>first person"}
    role -->|"coordinator or admin"| settled["Counts as it is"]
    role -->|reviewer| second["A second reviewer answers,<br/>and is not told about the first"]
    second --> same{"Same clear<br/>answer?"}
    same -->|yes| settled
    same -->|no| flagged["Unclear, set aside"]
    flagged --> third["Somebody else decides"]
    third --> settled
```

- "Not sure" is not a clear answer, whoever gives it: the story is set aside too.
- Nobody can review a story they recorded. Two reviewers who differ cannot settle it themselves.
- `narrative_reviews` holds what counts now, with a version number. If two people save at once, the slower one gets
  `409` instead of overwriting the other.
- `review_answers` holds the first two answers as they were given and is never changed. Agreement (Cohen's Kappa) is
  calculated from it.
- A settled story is `verified` if the reviewer chose the same topic as the app, or else `corrected`. This is used for the accuracy page.
- The accuracy page shows Macro F1, Kappa and the results of each language, and warns below 30 stories.

### The map

`/map` in the web app draws the sub-counties from `frontend/src/lib/sub-county-shapes.ts`, so no outside map service is asked. The
borders are the IEBC constituencies published by OCHA (CC BY 3.0 IGO; keep the credit under the map). The shade shows how many
stories were reviewed, not what was found, because a map of findings would look like a map of risk. The page asks for new numbers every minute.

---

## 6. Translation and speech

```mermaid
sequenceDiagram
    participant A as App
    participant B as API
    participant D as jobs table
    participant W as Worker
    A->>B: POST /api/jobs/transcribe (recording)
    B->>D: Adds a job
    B-->>A: 202 and the job ID
    W->>D: Takes the oldest job
    W->>W: Loads the model if needed, works
    loop until it is done
        A->>B: GET /api/jobs/ID
        B-->>A: queued or running
    end
    W->>D: Saves the result, deletes the recording
    A->>B: GET /api/jobs/ID
    B-->>A: completed, with the text
```

| Task | Model | Notes |
|---|---|---|
| Speech to text, English and Kiswahili | `whisper-small`, or `paza-whisper-turbo` | Maa is refused, because the results are too poor |
| English ↔ Kiswahili | `facebook/nllb-200-distilled-600M` | Drafts only |
| English → Maa | The same with a community-made adapter | Drafts only; a Maa speaker must check each one. Non-commercial licence |

How to set up and change the models is in [chapter 20](#20-setting-up-the-ai-models).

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

---

## 7. Login and permissions

```mermaid
flowchart LR
    r["Request<br/>to /api"] --> a["Public route?<br/>Login, refresh,<br/>logout, health"]
    a -->|no| b["From our own<br/>pages? (cookies)"]
    b --> c["Token valid,<br/>session and<br/>user active?"]
    c --> d["Role allowed<br/>for this route?"]
    d --> e["Temporary<br/>password<br/>replaced?"]
    e --> ok["Runs"]
    a -->|yes| ok
    b -->|no| x["403"]
    c -->|no| y["401"]
    d -->|no| x
    e -->|no| x
```

After that, the SQL returns only stories of the user's organisation, and for field workers only their own.
A new route is closed until someone adds it to `ACCESS` in `backend/app/security.py`.

### Sessions

```mermaid
sequenceDiagram
    participant A as App
    participant B as API
    participant D as PostgreSQL
    A->>B: Email and password
    B->>D: Compares the Argon2id hash
    B-->>A: Access token (15 min) and refresh token (14 days)
    A->>B: Requests with the access token
    B->>D: Is the session still active?
    B-->>A: Data
    Note over A,B: After 15 minutes
    A->>B: Refresh token
    B->>D: Marks it as used, stores the hash of a new one
    B-->>A: New pair of tokens
    Note over B,D: A used token that comes back later<br/>ends the whole session
```

- **Web:** both tokens are in cookies that scripts cannot read (`HttpOnly`, `SameSite=Lax`, HTTPS only on a server). **Phone:** in the
  system's secure storage.
- A login ends after 30 days at the latest. The database stores only hashes of passwords and refresh tokens.
- Deactivating a user, changing a role and logging out take effect with the next request.
- After 5 failed logins for one account from one address, or 30 from one address, the API answers `429` for up to 15 minutes.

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
| Review online items, add one by hand | | yes | yes | yes |
| Search online sources, delete what was found | | | yes | yes |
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

There is no page for adding organisations. The installation has one, `default`. To add another on a server:

```bash
docker compose exec db-postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
INSERT INTO organizations (name, slug) VALUES ('Name of the organisation', 'its-short-name');
SQL
docker compose exec backend python -m scripts.create_admin --org its-short-name
```

---

## 8. Consent and withdrawal

```mermaid
sequenceDiagram
    actor N as Narrator
    actor W as Worker
    participant B as API
    participant D as PostgreSQL
    N->>W: Withdraws, with or without the code
    W->>B: POST /api/ethics/withdraw-consent/ID
    B->>D: One transaction
    Note over W,D: Deletes the story, details, reviews and answers.<br/>Adds a signed event and an audit entry.
    B-->>W: Deleted
    Note over B,D: The ID can never be stored again
```

What remains is the random ID, the organisation and the times. The app cannot delete two kinds of copies: files that someone
downloaded, and encrypted backups until they expire.

### The signed log

```mermaid
flowchart LR
    e1["Event 1<br/>signature A"] --> e2["Event 2<br/>signature B covers<br/>event 2 and A"] --> e3["Event 3<br/>signature C covers<br/>event 3 and B"]
    key["CONSENT_SIGNING_KEY<br/>not in the database"] -.-> e1
    key -.-> e2
    key -.-> e3
```

- **Consent ledger.** At `/ethics`, coordinators and admins see what the consent log says about each narrative of their organization: recorded at submission, stated in the old files, withdrawn, or nothing. It does not claim legal compliance, or that anyone checked the consent independently.
- **Signed consent log.** Each event is signed when it is written (HMAC-SHA256 with `CONSENT_SIGNING_KEY`), and each signature includes the one before it. **Check the log** on that page, or `python -m scripts.check_consent_log` in `backend/`, shows whether an event was changed, added or removed.
  - Keep a copy of the key apart from the database backups, and never change it: events signed with another key can no longer be checked. Whoever has both the key and the database can rewrite the log.
  - A check cannot see that the *newest* events are missing. Note the last signature that the script prints somewhere outside the server, and compare it later.
  - Events from before migration `0005` stay unsigned. The first signature covers them, so later changes to them are noticed, but earlier ones are not.

---

## 9. Database

```mermaid
erDiagram
    organizations ||--o{ users : has
    organizations ||--o{ narratives : owns
    users ||--o{ narratives : records
    users ||--o{ refresh_tokens : "is logged in with"
    users ||--o{ jobs : starts
    narratives ||--|| narrative_contents : "has text"
    narratives ||--o| narrative_reviews : "current review"
    narratives ||--o{ review_answers : "up to two answers"
    users ||--o{ review_answers : gives
    narratives {
        uuid id
        text age_band
        text sub_county
        text origin
        uuid org_id
    }
    narrative_contents {
        uuid narrative_id
        text body
        text label
        text prediction_label
        jsonb analysis
    }
    consent_events {
        uuid narrative_id
        text event
        timestamptz occurred_at
        text signature
    }
    audit_logs {
        text action
        text resource_id
        jsonb details
    }
```

`consent_events` and `audit_logs` have no link to `narratives` on purpose, because they must outlive a deleted story.

| Table | Holds | The app's role may |
|---|---|---|
| `narratives` | Age band, gender, sub-county, organisation, date, `origin` | read, add, delete |
| `narrative_contents` | The text and its analysis. Neither row can exist without the other | read, add, delete |
| `narrative_reviews` | The review that counts now | read, add, change |
| `review_answers` | The first two answers | read, add |
| `consent_events` | Consent given and withdrawn, signed | read, add |
| `audit_logs` | Who did what and when, never story text | read, add |
| `organizations` | Partner organisations | read |
| `users`, `refresh_tokens` | Accounts and sessions, with hashes only | read, add, change some columns |
| `jobs` | Waiting and running AI jobs, and results of the last hour | everything |
| `lexicon_terms` | Terms that admins added | read, add |
| `online_items` | Public news and posts, for 30 days. No link to `narratives` | everything |
| `online_seen`, `online_status`, `online_schedule` | What was found before (without text), how the last searches went, automatic searches | everything |

- **Two database users.** The owner creates and changes tables and is used only by `migrate`. The API and the worker use
  a limited role, so even a flaw in the API could not edit the consent log. Triggers refuse such changes too.
- **`origin`** is `field`, `unverified` (older records), `generated_sample` or `automated_test`. Accuracy figures use `field` only.
- **Migrations** are in `backend/app/migrations/versions/` (now 0001 to 0008). They only go forward. To go back, restore a backup.

---

## 10. API

In development, `http://localhost:8000/docs` lists every route with its fields. On a server that page is switched off.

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
| `GET` | `/api/online`, `/api/online/summary` | Public news and posts, a page at a time, filtered with `reviewed`, `source` and `county`; counts and the state of each source. See [Online sources](online-sources.md) |
| `POST` | `/api/online/collect`, `/schedule`, `/{id}/remove`, `/remove-all` | Search one source, set automatic searches (`every_hours`: 24, 168 or null), delete (coordinators and admins) |
| `POST` | `/api/online/add`, `/api/online/{id}/review` | Add something by hand, or answer what an item is about |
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

---

## 11. Code layout and technology

```
├── docker-compose.yml          Caddy, PostgreSQL, migrations, API, worker, web app
├── docker-compose.dev.yml      Opens ports 3000, 8000 and 5433 on this computer only
├── Caddyfile                   HTTPS, routing, security headers, upload limits
├── run-dev.sh                  Starts everything for development
├── .env.example                Template for .env, which is never committed
├── scripts/                    Backups (with systemd timers), demo data, command line tools
├── docs/                       This guide, the ethical model draft, the Maa review sheet
├── backend/
│   ├── app/
│   │   ├── main.py             Starts the API, adds the routes
│   │   ├── config.py           Settings from the environment
│   │   ├── security.py         Passwords, tokens, the role table ACCESS
│   │   ├── accounts.py         Users and sessions
│   │   ├── database.py         Connections, queries, audit log
│   │   ├── consent_log.py      Signs and checks consent events
│   │   ├── reviews.py          Review queue, two answers; agreement.py, signals.py: figures
│   │   ├── jobs.py, worker.py  The queue and the process that works it off
│   │   ├── schemas.py          Accepted values and limits
│   │   ├── setup_database.py   Creates the role, runs the migrations
│   │   ├── migrations/         Alembic, plain SQL
│   │   ├── online/             Public news and posts: sources, cleaning, automatic searches
│   │   ├── nlp/                Lexicon, classifier, topic model, translator
│   │   └── routers/            One file per group of routes
│   ├── scripts/                First admin, log check, model training and preparation
│   └── tests/
├── frontend/src/
│   ├── app/                    One folder per page
│   ├── components/, hooks/     Parts of pages, data loading
│   ├── lib/                    Session, page access, encrypted browser storage
│   ├── proxy.ts                Sends visitors without a session to the login
│   └── shared/                 Also used by the phone app
└── mobile/src/                 Screens, encrypted files, app lock, voice
```

| Layer | Technology |
|---|---|
| Web app | Next.js 16, React 19, TypeScript 5, Tailwind CSS 4, TanStack Query 5 |
| Phone app | Expo SDK 58, React Native 0.88, React 19, TypeScript 6 |
| API | Python 3.12, FastAPI 0.143, Uvicorn 0.54, Pydantic 2 |
| Database | PostgreSQL 16, psycopg 3, Alembic |
| AI | PyTorch 2.14 (CPU), Transformers 5, PEFT, CTranslate2 4.9, faster-whisper 1.2 |
| Security | Argon2id (argon2-cffi), PyJWT, HMAC-SHA256, WebCrypto, expo-crypto |
| Server | Docker Compose, Caddy 2 |

Exact versions are in `backend/requirements.txt`, `frontend/package-lock.json` and `mobile/package-lock.json`.

---

## 12. Settings

All settings are in `.env` in the main folder. Copy `.env.example`, which explains each one.

| Setting | Needed | What for |
|---|---|---|
| `POSTGRES_PASSWORD` | yes | Owner of the database. PostgreSQL keeps the one from the first start |
| `POSTGRES_APP_PASSWORD` | yes | Limited role of the API and the worker. Must be a different one |
| `JWT_SECRET_KEY` | yes | Signs logins. Changing it logs everyone out |
| `CONSENT_SIGNING_KEY` | yes | Signs the consent log. **Never change it**, and keep a copy away from the backups |
| `DOMAIN` | on a server | Public address, such as `kingabinti.example.org` |
| `CORS_ORIGINS`, `AUTH_COOKIE_SECURE` | no | Leave empty. The defaults are right on a server and with `run-dev.sh` |
| `TOPIC_CLASSIFIER` | no | `keywords` (default) or `model` |
| `ONLINE_LIVE`, `YOUTUBE_API_KEY` | no | Let coordinators search public news and posts. Read [Online sources](online-sources.md) first |
| `TRANSLATOR_ENABLED`, `TRANSLATION_ENGINE` | no | Switch translation off, or use the faster engine |
| `STT_MODEL` | no | Model for speech |
| `MODEL_IDLE_MINUTES` | no | When the worker gives back the memory of its models. Default 15 |

Make each of the four secrets with its own run of:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

If a secret was ever committed or shared, replace it. Deleting it from the file is not enough.

---

## 13. Deploying on a server

```mermaid
flowchart TD
    a["1. Server with Docker,<br/>domain points to it"] --> b["2. Get the code,<br/>fill in .env"]
    b --> c["3. docker compose up --build -d"]
    c --> d["PostgreSQL starts"] --> e["migrate prepares the tables"] --> f["API and worker start"] --> g["Web app and Caddy start,<br/>Caddy gets the certificate"]
    g --> h["4. Create the first admin"] --> i["5. Set up backups"] --> j["6. Check everything"]
```

### What you need

- **A Linux server** with Docker and the Compose plugin. It works at any provider, for example AWS EC2, or on a computer of the partner.
- **Memory.** Translation with the default engine needs up to 3.7 GB for the worker alone, and the faster engine up to 2.3 GB (measured).
  Plan for 8 GB in all, or 4 GB with `TRANSLATOR_ENABLED=false`. These two totals are estimates.
- **Disk.** 4 to 5 GB for the models, plus the Docker images, the database and backups. 40 GB is a reasonable start (estimate).
- **A domain name.** Certificates are made for a name, so a bare IP address is not enough.
- **Open ports:** 80 and 443. Port 22 for yourself only. Never open 5432, 8000 or 3000.

On AWS this means: an EC2 instance with Ubuntu, an Elastic IP so that the address stays the same, encryption switched on for the disk, and
a security group with TCP 80 and 443 for everyone, UDP 443 if you want HTTP/3, and TCP 22 for your own address only.

### Step by step

**1. Point the domain at the server.** Add an A record with the server's IP address. Check it before you go on, because the
certificate depends on it:

```bash
getent hosts kingabinti.example.org
sudo ss -ltnp '( sport = :80 or sport = :443 )'    # must list nothing
```

**2. Get the code and fill in the settings.**

```bash
git clone https://github.com/muthuieric/Kinga_Binti.git
cd Kinga_Binti
cp .env.example .env
chmod 600 .env
nano .env        # the four secrets and DOMAIN; leave CORS_ORIGINS and AUTH_COOKIE_SECURE empty
```

**3. Start it.** The first build takes a while.

```bash
mkdir -p backend/models    # before Docker creates it as root: the API runs as user 1000
docker compose up --build -d
docker compose ps          # backend must become "healthy"
```

If `id -u` is not 1000, also run `sudo chown -R 1000 backend/models`, or the models cannot be downloaded.

**4. Create the first admin.** Accounts from another computer do not exist here, unless you restore a backup.

```bash
docker compose exec backend python -m scripts.create_admin
```

**5. Set up the nightly backups**, and copy them to another place. See [chapter 16](#16-backups-and-restoring).

**6. Check it.**

- `https://YOUR_DOMAIN` opens without a warning, and `http://` leads to it.
- `https://YOUR_DOMAIN/api/health/ready` answers `{"status":"ready"}`.
- You can log in, and each role sees only its pages.
- A made-up test story can be saved, reviewed and withdrawn.
- Translate one sentence. The first time takes minutes, because the model is downloaded.

### Before real stories are collected

The software being online does not mean that it may be used. These are still open:

- ethics approval, data-sharing agreements and the rules for under-18s; see the [ethical model](ethical-model.md)
- the partner's own help contact in `frontend/src/shared/safeguarding.json`
- if public news and posts are to be collected: the list in [Online sources](online-sources.md#before-real-use)
- a Kiswahili speaker's check of the consent texts, and consent texts in Maa
- `CONSENT_SIGNING_KEY` and the backup passphrase stored safely in a second place

---

## 14. Building the phone app

**For trying it out,** use Expo Go; see [Testing on your own phone](#testing-on-your-own-phone).

**For field use,** you need an installable app. This is not set up yet, and nobody has built one so far. What is missing:

1. In `mobile/app.json`, a unique name for the app: `android.package`, and `ios.bundleIdentifier` for iPhones. It cannot be changed after publishing.
2. In `mobile/.env`, `EXPO_PUBLIC_API_BASE_URL=https://YOUR_DOMAIN`. It is built into the app. Release builds refuse any address without `https://`.
3. A signing key. Keep it safe: without it you cannot publish updates.
4. A build, either on your own computer with Android Studio (`npx expo prebuild`, then a signed release build), or with Expo's EAS
   service, which uploads the source code to Expo.
5. A test on real phones: recording, app lock, offline saving and sending later.

After every change of accepted form values or rules, rebuild the phone app as well as the server.

---

## 15. Running it for development

You need Docker, Python 3.12 with `ffmpeg`, and Node.js 20 or newer.

```bash
cp .env.example .env                  # fill in the four secrets
python3 -m venv backend/venv
backend/venv/bin/pip install -r backend/requirements.txt
(cd frontend && npm install)
./run-dev.sh
```

| | Development (`run-dev.sh`) | Server (Docker Compose) |
|---|---|---|
| Address | http://localhost:3000, API on port 8000 | https://YOUR_DOMAIN, API under `/api` |
| PostgreSQL | In Docker, on `127.0.0.1:5433` | In Docker, not reachable from outside |
| API, worker, web app | Processes on your computer | Containers |
| HTTPS | no | yes, through Caddy |
| `/docs` and generated samples | yes | no |
| After changing code | API and web app reload; restart for the worker | `docker compose up --build -d` |

Use `localhost`, not `127.0.0.1`, or the login fails.

### Starting the parts one by one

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

### Testing on your own phone

This uses your real development database, not demo data. Make a backup first with `python3 scripts/backup.py create`
(see [Backups](#backups)), and use made-up stories only: the consent record of a story stays in the log even after the
story is withdrawn.

1. Install **Expo Go** on the phone, and connect it to the same private Wi-Fi as the computer.
2. Find the computer's Wi-Fi address with `hostname -I`. Use it wherever `COMPUTER_IP` stands below.
3. In one terminal, start the server so that other devices can reach it:
   ```bash
   HOST=0.0.0.0 ./run-dev.sh
   ```
4. In a second terminal, start the phone app:
   ```bash
   cd mobile
   npm install        # the first time
   EXPO_PUBLIC_API_BASE_URL=http://COMPUTER_IP:8000 npx expo start -c
   ```
   The address in the command is used instead of the one in `mobile/.env`. To leave it out of the command, change it there.
5. Scan the QR code with Expo Go (Android) or the camera (iPhone), and log in with your normal account.

**If the login says that the server did not answer in time,** open `http://COMPUTER_IP:8000/api/health/ready` in the phone's
browser. If no short text appears there either, the computer's firewall is probably blocking port 8000. The app itself can
still load, because it comes through another port, 8081. On Ubuntu with `ufw`, allow your own network. For a computer at
`192.168.1.20` that is usually `192.168.1.0/24`:

```bash
sudo ufw allow from 192.168.1.0/24 to any port 8000 proto tcp
```

If the QR code does not load the app either, do the same for port 8081. Remove the rule when you have finished testing:

```bash
sudo ufw delete allow from 192.168.1.0/24 to any port 8000 proto tcp
```

Logins and stories cross the Wi-Fi unencrypted here. Never enter real stories this way, and never use a public Wi-Fi.

### Demo data for trying out the app

`scripts/demo_data.py` adds made-up stories to a database of their own, `kingabinti_demo`. The app's
own database is never opened, so demo stories cannot reach real counts, exports, consent records or
backups. PostgreSQL must be running (an earlier `./run-dev.sh` leaves it running).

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

---

## 16. Backups and restoring

```mermaid
flowchart LR
    db[("Database")] -->|"every night, 02:00"| enc["Encrypted backup<br/>AES-256"]
    enc --> test["Every Sunday:<br/>restored as a test"]
    enc --> copy["Your copy in<br/>another place"]
    enc -->|"after 30 days"| gone["Deleted"]
    enc -->|"if needed"| new[("New database")] --> wd["Withdrawals<br/>reapplied"] --> swap["Swapped with<br/>the old one"]
```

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

---

## 17. Updating, checking and fixing

### Updating a server

```bash
python3 scripts/backup.py create      # first, because migrations only go forward
git pull
docker compose up --build -d
docker compose ps
```

### Looking after it

```bash
docker compose ps                                   # is everything running?
docker compose logs --since 1h backend worker caddy # messages; never contain story text
curl -fsS https://YOUR_DOMAIN/api/health/ready      # API and database
python3 scripts/backup.py list                      # is the newest backup from last night?
docker compose exec backend python -m scripts.check_consent_log
```

Nobody is told when something fails, so look regularly, or let an outside service watch the health address.

### If something does not work

| What you see | Probable cause and what to do |
|---|---|
| Compose stops with "… is not set" | A secret is missing in `.env` |
| Certificate warning, or no page | The domain does not point here, or port 80 or 443 is closed. See `docker compose logs caddy` |
| `migrate` fails with a wrong password | The password in `.env` is not the one from the first start. Put the old one back |
| `backend` does not become healthy | Read `docker compose logs migrate backend`. The API does not start without the database or with weak secrets |
| "Port 8000 is used" with `run-dev.sh` | An earlier one is still running. Stop it with Ctrl+C |
| A login that works elsewhere is refused | Accounts belong to one database. The demo database and a new server have their own |
| The phone app says the server did not answer in time | The firewall blocks port 8000, or the address is old. See [Testing on your own phone](#testing-on-your-own-phone) |
| The browser console reports a "hydration mismatch" with `cz-shortcut-listen` | A browser extension changed the page. It is not an error of the app |
| Login seems to work, then the login page returns | In development, open `localhost` and not `127.0.0.1`. On a server, use `https://` |
| Translation or speech stays "waiting" | The worker is not running, or is downloading a model. See its log |
| The worker is ended again and again | Too little memory. Use the faster engine, or switch translation off |
| A model cannot be downloaded | `backend/models` belongs to root: `sudo chown -R 1000 backend/models` |
| The consent log says "other key" | `CONSENT_SIGNING_KEY` was changed. Put the old one back |

---

## 18. Tests

```mermaid
flowchart LR
    push["Push or pull request"] --> be["Backend<br/>pytest with PostgreSQL,<br/>backup and restore"]
    push --> we["Web app<br/>types, ESLint,<br/>unit tests, build"]
    push --> ph["Phone app<br/>types, Android bundle"]
```

The backend tests need a running PostgreSQL (see [chapter 15](#15-running-it-for-development)). They create and empty their own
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
phone app, see [its README](../mobile/README.md).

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

For the web app, in `frontend/`: `npm test`, `npx tsc --noEmit`, `npx eslint src` and `npm run build`. For the phone app, in `mobile/`:
`npx tsc --noEmit`. The phone app has no automatic tests of its own.

---

## 19. Training a topic model

```mermaid
flowchart TD
    rev["Reviewed<br/>field stories"] --> check["check<br/>enough stories?"]
    check --> cv["crossvalidate<br/>is the method stable?"]
    cv --> train["train<br/>70 / 15 / 15"]
    train --> better{"Better than<br/>the keywords?"}
    better -->|no| keep["App keeps<br/>the keywords"]
    better -->|yes| use["TOPIC_CLASSIFIER=model"]
```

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

---

## 20. Setting up the AI models

The models are optional. Without them, only translation and voice recording are missing.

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

### Translation

Kinga Binti can translate English text into Maa using a community-trained adapter:

- **Base model:** `facebook/nllb-200-distilled-600M`
- **Adapter:** [`KnoxDevelopers/English-to-Maasai-language-translation-LoRA`](https://huggingface.co/KnoxDevelopers/English-to-Maasai-language-translation-LoRA) — a PEFT LoRA (r=16, α=32), licence **cc-by-nc-4.0 (non-commercial)**

#### Enabling it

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

#### Hardware expectations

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

#### A faster engine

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
before you switch. Give them [the review sheet](maa-review/review-sheet.md), and keep
[the key](maa-review/key.md) until they have finished.

To switch, make the copies once. This downloads nothing, takes about two minutes, 1.5 GB of disk space
and 3.5 GB of free memory. Then set `TRANSLATION_ENGINE=ctranslate2` and restart the API and the worker.
To go back, remove the line and restart them:

```bash
(cd backend && venv/bin/python -m scripts.get_fast_translator)
```

#### The `mas_Latn` token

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

#### Accuracy caveat — read before relying on output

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

### Translating the interface

The web app's texts are in `frontend/src/shared/messages/`: `en.ts`, `sw.ts` and `maa.ts`. The language is remembered in the browser. The server always receives the English form values, so records stay comparable. Both apps use the same files.

- **Kiswahili** (`sw.ts`) is complete but was drafted by the developers. A Kiswahili speaker should check it, above all the texts about consent and withdrawal.
- **Maa** (`maa.ts`) has only short menu labels, and no Maa speaker has checked them. The app says so while Maa is selected and shows Kiswahili for everything else. Texts about consent, withdrawal or deleting must not be added before a Maa speaker has written or confirmed them; a test enforces this. Change that test together with the confirmed texts.

---

## 21. Known limits

- **No trained model.** Keywords miss stories told in other words, and react to harmless ones.
- **One API process.** Failed logins are counted in memory, so several processes would each count for themselves. More workers
  can run side by side.
- **One server.** If it fails, the app is offline until it is back. Phones and browsers keep new stories in the meantime.
- **No second login step** such as a code by phone, not even for admins.
- **No alarms.** Failed backups and stopped parts are only visible to those who look.
- **Full access to the server means access to the stories.** The database itself is not encrypted, so encrypt the server's disk.
- **Downloads and backups** still contain a story after its consent was withdrawn, until they are deleted.
- **The phone app** has not been built for release or tested in the field.

---

## 22. Moving from the old files

Only for installations from before PostgreSQL.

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
