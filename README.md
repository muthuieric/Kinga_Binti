# Kinga Binti — Community Narrative Monitor

Kinga Binti helps community organisations in **Narok and Kajiado Counties, Kenya**, to record and understand stories about
**female genital mutilation (FGM)** and **child marriage**. Field workers record a story with the narrator's consent, in English,
Kiswahili or Maa. The app points out words that may matter, and **people decide what each story means**.

> **Prototype.** Not ready for real stories yet. The words are found with a keyword list; no AI model has been trained for it.
> Ethics approval, agreements with partners, the rules for under-18s and checks of the Kiswahili and Maa texts are still open.

| Read this | For |
|---|---|
| This page | What the app does, how to use it, how to start it |
| [Technical guide](docs/TECHNICAL.md) ([PDF](docs/Kinga_Binti_technical_guide.pdf)) | How it works inside, how the parts are connected, deployment, backups, API |
| [Ethical model](docs/ethical-model.md) | Draft on consent, data sovereignty and trust, with the open decisions |
| [Phone app](mobile/README.md) | Running the phone app |

## Contents

1. [How it works](#1-how-it-works)
2. [Who can do what](#2-who-can-do-what)
3. [Start it on your computer](#3-start-it-on-your-computer)
4. [Put it on a server](#4-put-it-on-a-server)
5. [Using the app](#5-using-the-app)
6. [How stories are protected](#6-how-stories-are-protected)
7. [What the app cannot do](#7-what-the-app-cannot-do)

---

## 1. How it works

```mermaid
flowchart TD
    consent{"Does the narrator<br/>agree?"} -->|no| none["Nothing is recorded"]
    consent -->|yes| story["The story is typed,<br/>or spoken and turned into text"]
    story --> online{"Connection?"}
    online -->|no| device["Waits encrypted<br/>on the device"] --> server
    online -->|yes| server["Stored on your server"]
    server --> words["The app marks words<br/>and suggests a topic"]
    words --> r1["Reviewers read it and answer,<br/>without seeing the suggestion"]
    r1 --> agree{"Do two reviewers<br/>agree?"}
    agree -->|no| third["Somebody else decides"] --> result
    agree -->|yes| result["Map, accuracy figures<br/>and downloads"]
    server -.->|"consent withdrawn,<br/>at any time"| deleted["Story deleted"]
```

1. **Consent.** The worker reads a text aloud. Until the narrator says yes, nothing can be written or recorded.
2. **Story.** Typed, or spoken in English or Kiswahili. The recording is turned into text on your own server and then deleted.
3. **Details.** Language, age group, gender, sub-county, organisation and topic. There is no field for a name.
4. **Suggestion.** The app looks for 109 known words in three languages and suggests FGM, child marriage, other or none. Field workers never
   see this, because the narrator is often next to them.
5. **Review.** Two reviewers answer independently, before they see the app's suggestion.
6. **Results.** The map shows how many stories were reviewed in each sub-county, not how common the practice is. The accuracy page
   compares the app with people, for each language.
7. **Withdrawal.** A narrator can change their mind at any time. The story is then deleted, and only a random code and the times remain.

**The parts:** a web app, a phone app, an API server, a worker for translation and speech, and one PostgreSQL database.
[See how they are connected](docs/TECHNICAL.md#1-the-system-in-one-picture).

---

## 2. Who can do what

| | Field worker | Reviewer | Coordinator | Admin |
|---|---|---|---|---|
| Record and read narratives | own only | yes | yes | yes |
| See the analysis | | after a review | yes | yes |
| Review stories, signals and accuracy | | yes | yes | yes |
| Review online items, add one by hand | | yes | yes | yes |
| Search online sources | | | yes | yes |
| Withdraw consent | own only | | yes | yes |
| Export, consent ledger | | | yes | yes |
| Manage users | | | | yes |

Each organisation sees only its own stories. Accounts are made by an admin, and every new user replaces the temporary password first.

---

## 3. Start it on your computer

You need Docker, Python 3.12 with `ffmpeg`, and Node.js 20 or newer.

```bash
cp .env.example .env                       # then fill in the four secrets, see below
python3 -m venv backend/venv
backend/venv/bin/pip install -r backend/requirements.txt
(cd frontend && npm install)
./run-dev.sh
```

The four secrets are `POSTGRES_PASSWORD`, `POSTGRES_APP_PASSWORD`, `JWT_SECRET_KEY` and `CONSENT_SIGNING_KEY`. Make a new value for each:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

In a second terminal, create the first admin:

```bash
(cd backend && venv/bin/python -m scripts.create_admin)
```

Then open **http://localhost:3000** and log in. Stop everything with Ctrl+C.

### Try it with demo data

Made-up stories in a database of their own, which never touches real ones:

```bash
python3 scripts/demo_data.py seed     # prints demo logins and a password
./run-dev.sh --demo                   # start on the demo database
python3 scripts/demo_data.py clear    # delete the demo data
```

Your normal login does not exist in the demo. Use the ones that `seed` prints. To go back, stop it and run `./run-dev.sh`.
[More about the demo data](docs/TECHNICAL.md#demo-data-for-trying-out-the-app).

---

## 4. Put it on a server

You need a Linux server with Docker, a domain name that points to it, and open ports 80 and 443.

```bash
cp .env.example .env && chmod 600 .env     # the four secrets, and DOMAIN=your.domain
mkdir -p backend/models
docker compose up --build -d
docker compose exec backend python -m scripts.create_admin
```

HTTPS is set up automatically. **Read [the full instructions](docs/TECHNICAL.md#13-deploying-on-a-server) first:** they cover the size of the server,
AWS, checks, and what must be settled before real stories are collected. Then set up [backups](docs/TECHNICAL.md#16-backups-and-restoring).

**Updating:** `python3 scripts/backup.py create`, then `git pull`, then `docker compose up --build -d`.

---

## 5. Using the app

### Opening the app

Open **http://localhost:3000** during local development, or `https://YOUR_DOMAIN` on a server, and log in. Accounts are made by an admin; see [Logins, roles and organizations](docs/TECHNICAL.md#logins-roles-and-organizations) for the first one. With a temporary password, the app asks for a new one before anything else.

### Pages

One bar stays at the top of every page, with **Report safely** and **Menu**. On wide screens it also shows the main pages of your role. The menu has all other pages your role can open, the language (English, Kiswahili, Maa), your password and **Log out**. A strip below the bar appears only while you are offline or stories are waiting.

| Page | URL path | Who | What it does |
|------|----------|-----|--------------|
| Home | `/` | Anyone, without a login | How stories are recorded, what a narrator consents to, and how to withdraw. Shows no data |
| Overview | `/dashboard` | Every role | Figures on the stories you can see |
| Record a story | `/capture` | Every role | Consent, then the story and its details. The analysis is shown after saving, but only to coordinators and admins |
| Translate | `/translate` | Every role | Drafts of outreach messages (English to Maa or Kiswahili, Kiswahili to English). Every Maa draft says that a Maa speaker must check it. A failed translation shows an error, never a word-by-word text |
| Review stories | `/review` | Reviewer, coordinator, admin | Read one story at a time and answer before seeing the app's guess. Reviewers start here |
| Stories | `/explorer` | Every role | Search, filter and open stories. Withdrawing consent and downloading are here, for the roles that may |
| Signals recorded | `/map` | Reviewer, coordinator, admin | A map of Narok and Kajiado, darker where more stories were reviewed. Choosing a sub-county shows what reviewers found there. Updates every minute |
| Accuracy | `/validation` | Reviewer, coordinator, admin | How often the app's guess matches people's answers. Cohen's Kappa and Macro F1 are under "Technical details" |
| Online sources | `/online` | Reviewer, coordinator, admin | Public news and posts about FGM, child marriage and GBV, kept apart from the stories. Off until it is [switched on](docs/online-sources.md) |
| Consent records | `/ethics` | Coordinator, admin | When consent was given and withdrawn. Not proof of legal compliance |
| Users | `/admin/users` | Admin | Add users, change roles, set temporary passwords, deactivate accounts. These three ask for a confirmation first |

### Recording a story

Four screens, the same in the web and the phone app:

1. **Consent.** Read the script aloud, in English or Kiswahili, and tap **Yes** or **No**. Nothing can be written or recorded before a yes. A later no deletes what was written.
2. **Story.** Write it, or record the voice (not for Maa: please type those). Recordings are transcribed on your own server only and are not kept. If that fails, **Try the recording again** repeats it.
3. **Details.** Nothing is filled in except the sub-county and language you used last, which are remembered for each user on the device. "Under 18" cannot be saved: the apps offer to delete the story, and the server refuses it, also in imports. This stays so until the rules for them are confirmed.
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

### "Report safely"

The button is on every page, also without a login. Everything it shows, in both apps, comes from one file: `frontend/src/shared/safeguarding.json`. It has Kenya's national lines: 1195 (gender-based violence), 116 (children) and 999 (police). Before field use, call each to check it, add what the partner organisation has confirmed, set `"confirmed": true`, and rebuild both apps:

| Key | What it is |
|---|---|
| `contacts[].name`, `contacts[].note` | Who it is and when to call, in English (`en`) and Kiswahili (`sw`) |
| `contacts[].phone` | The number to call. Empty: the app says that it is not configured |
| `steps[]` | What to do first, in this order. Left out while empty |
| `confirmed` | While `false`, the app says that the partner organisation's own contact is missing |

---

## 6. How stories are protected

- **Consent first.** The server refuses a story without it. A signed log shows if consent records were changed later.
- **No names.** The form asks for none, and age is a range. A story can still identify someone, so narrators are asked to leave names out.
- **Your own server.** Stories and voices are not sent to outside AI services.
- **Encryption.** HTTPS on the way, encrypted while waiting on a device, and encrypted backups.
- **Every reading and download is logged,** without the text of the story.
- **Adults only.** Stories from anyone under 18 are refused until the partner has confirmed its rules.

### Privacy on the screen

- Lists and records cover story texts until you tap **Show story**.
- The phone app is also covered when it leaves the screen and when it starts, and then asks for the phone's fingerprint, face, PIN or pattern. On a phone without a screen lock the app does not open, and says how to set one. Screenshots and screen recordings are blocked while someone is logged in.

Details: [login and permissions](docs/TECHNICAL.md#7-login-and-permissions) and [consent and withdrawal](docs/TECHNICAL.md#8-consent-and-withdrawal).

---

## 7. What the app cannot do

- **It does not understand a story.** It finds words. A survivor and a supporter can use the same ones, so people have to decide.
- **It does not show how common FGM or child marriage is.** It shows where stories were collected.
- **It does not call for help.** "Report safely" shows numbers to call, but alerts nobody.
- **It does not write spoken Maa down,** and its Maa translations are drafts that a Maa speaker must check.
- **It does not prove that consent was given freely,** or that the law was followed.
- **It cannot delete downloaded files** when consent is withdrawn. Whoever downloaded them has to do it.

The earlier plan of the project is in [harmful-practice-nlp-tool.md](harmful-practice-nlp-tool.md). Parts of it are out of date.
