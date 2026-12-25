# Kinga Binti — Community Narrative Monitor

## Implementation Plan

---

## 1. Project Overview & Research Objectives
This project operationalises an NLP-based research tool for detecting discourse patterns associated with harmful traditional practices (Female Genital Mutilation [FGM], Child Marriage, and gendered harmful norms) in Narok and Kajiado Counties, Kenya.

### Objectives Addressed:
- **Objective 1 (Model Development):** Bilingual NLP model (Swahili and Maa narratives) capable of tokenising, classifying, and scoring harmful practice discourse.
- **Objective 2 (Validation & Field Relevance):** Validation framework comparing predictions against ground-truth labels and field data from community-based organisations (e.g. Tareto Africa Trust).
- **Objective 3 (Ethical AI & Data Sovereignty):** Ubuntu-informed ethical model with mandatory informed consent gating, pseudonymisation, separation of narrative text from demographic metadata, and community-controlled export.

---

## 2. Technology Stack Selection (Upgraded Architecture)
Replacing the paper's initial vanilla HTML/CSS/JS and Flask prototypes with modern, production-grade frameworks:

| Component | Technology | Rationale |
|---|---|---|
| **Frontend** | Next.js (App Router), TypeScript, Tailwind CSS, Lucide Icons | Mobile-responsive, component-driven, trilingual (EN/SW/MAA), accessible on field tablets/smartphones |
| **Offline Cache** | Planned (not built yet) | Offline-first narrative entry for rural Narok/Kajiado with automatic synchronization when network is restored |
| **Backend API** | Python FastAPI, Pydantic v2, Uvicorn | Async performance, strict data validation, auto-generated OpenAPI documentation, CORS support |
| **NLP Pipeline** | English/Swahili/Maa keyword lexicon | Rule-based matching. The code to train a transformer (AfroXLMR) is there; no model has been trained yet, because it needs human-labelled stories |
| **Database** | PostgreSQL 16 | Demographic details, narrative text with its analysis, and an add-only consent log, in three linked tables |
| **Containerization** | Docker Compose | Single-command orchestration for PostgreSQL, FastAPI backend, and Next.js frontend |

---

## 3. Data Schema & Architecture

The schema is defined in `backend/app/migrations/versions/`:

- `narratives`: one row per narrative with age band, gender, sub-county, organisation, collection date and `origin` (`field`, `unverified`, `generated_sample`, `automated_test`).
- `narrative_contents`: the text, label, prediction, stance and analysis. Deleted together with its `narratives` row; neither can exist alone.
- `consent_events`: `granted` and `withdrawn` events by narrative ID, signed when they are written. Rows can only be added, and a withdrawn ID can never be stored again.
- `organizations`, `users`, `refresh_tokens`: accounts and sessions. Every narrative belongs to an organization, and field workers see only their own.
- `audit_logs`: logins, reads, exports, withdrawals and user changes, without narrative text. Rows can only be added.

---

## 4. API Endpoints (FastAPI)

All of these need a login, except the health check. The README lists what each role may do.

1. `POST /api/submit`:
   - Enforces `consent_given == True` (HTTP 400 rejection if False).
   - Generates unique pseudonymised `narrative_id`.
   - Runs NLP inference (Swahili/Maa transformer + lexical analysis).
   - Stores the details, the text and the consent event in PostgreSQL in one transaction.
   - Returns classification results, confidence, and storage confirmation.

2. `GET /api/narratives`:
   - Paginated list of narratives with filtering by language, sub-county, category, and date.

3. `GET /api/stats`:
   - Aggregated metrics: narrative counts per sub-county, language distribution, predicted practice distribution, consent audit count.

4. `GET /api/export?format=csv|json`:
   - Dual-format data export combining joined metadata and analysis for offline validation with community-based organisations.

5. `GET /api/health`:
   - System health, database connection checks, and model readiness status.

---

## 5. Implementation Roadmap (Step-by-Step)

- [x] **Phase 1: Project Scaffolding & Storage Infrastructure**
  - Created directory structure (`backend/` and `frontend/`).
  - Configured `docker-compose.yml` for PostgreSQL, FastAPI, and Next.js.
  - Implemented FastAPI backend with a PostgreSQL connection pool; it does not start without the database.

- [x] **Phase 2: Bilingual NLP Engine & API Development**
  - Implemented the Swahili & Maa classification pipeline with domain-specific lexicons (FGM, Child Marriage terms in Maa and Swahili).
  - Implemented `/api/narratives/submit` (and legacy `/submit`) with strict consent verification.
  - Implemented `/api/export` (and legacy `/export`), `/api/stats`, and `/api/health`.
  - Added and passed 7 automated backend tests for API endpoints, consent gating, and stance classification.

- [x] **Phase 3: Next.js Frontend with Trilingual UI**
  - Authored `DESIGN.md` conforming to Mara Savanna civic tokens.
  - Scaffolded Next.js application with Tailwind CSS and TypeScript.
  - Implemented Trilingual dictionary (English, Swahili, Maa).
  - Built responsive Data Entry Form with mandatory consent verification modal.
  - Offline sync queue: not built yet; submissions currently need a connection.
  - Built Analytics & Data Export dashboard.
  - Successfully verified Next.js production build (`next build`).

- [x] **Phase 4: Integration, Validation & Verification**
  - Verified backward compatibility with original paper routes (`/submit` and `/export`).
  - Verified end-to-end classification across Maa (*emuratare*, *esiankiki*, *enkaputi*) and Swahili (*ukeketaji*, *ndoa za mapema*) narratives.
  - Verified dual CSV & JSON export formats for comparison with CBO records (Objective 2).

- [x] **Phase 5: Academic Rigor, GIS Spatial Analytics & Ubuntu Governance**
  - Built interactive GIS Spatial Risk & Discourse Prevalence Map (`/map`) across all 11 sub-counties of Narok and Kajiado.
  - Implemented an evaluation of the keyword lexicon against human labels (`/api/narratives/lexicon-evaluation`) tracking the thesis target ($F_1 \ge 0.75$). It is not cross-validation: no model is trained.
  - Developed a consent ledger (`/ethics`) based on an append-only, signed event log, with Right-to-be-Forgotten consent withdrawal. Compliance with the Kenya DPA 2019 has not been assessed.
  - Implemented Oral Audio Interview Recording and transcription capture for field workers.
  - Integrated Interactive Explainable AI (XAI) Token Highlighter with dialect origin, weight, and qualitative translation tooltips.
  - Developed synthetic field narrative generator (`POST /api/narratives/seed-corpus`) supporting the 800+ benchmark narrative corpus.
  - Verified all 11 backend, NLP, GIS, and Ethics test suites with 0 errors.


