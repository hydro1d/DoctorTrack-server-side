# DoctorTrack — API Server (`DoctorTrack-server-side`)

> Companion Frontend Repository: [DoctorTrack-client-side](https://github.com/hydro1d/DoctorTrack-client-side)

## Description

**DoctorTrack** is a calm, human-centric healthcare administration platform enabling clinics to manage physicians, track assigned patient caseloads, and monitor practice-wide clinical analytics. `DoctorTrack-server-side` is the standalone RESTful API built with Node.js, Express, TypeScript, Zod, and MongoDB/Mongoose, featuring strict JWT route protection, `helmet` + `compression` + `express-rate-limit` hardening, indexed global search (`GET /api/search`), safe physician deletion (reassignment or explicit cascade), and a single-query MongoDB aggregation endpoint powering dashboard analytics and recent clinical activity.

---

## Setup Guide

### Prerequisites
- **Node.js** `v20+` and **npm** `v10+`
- **MongoDB** `v6.0+` (local instance or MongoDB Atlas connection string)

### 1. Clone Both Repositories
```bash
git clone https://github.com/hydro1d/DoctorTrack-server-side.git
git clone https://github.com/hydro1d/DoctorTrack-client-side.git
```

### 2. Configure & Start the Backend (`DoctorTrack-server-side`)
```bash
cd DoctorTrack-server-side
npm install
cp .env.example .env
# Edit .env with your MONGODB_URI, JWT_SECRET, and CLIENT_URL (e.g., http://localhost:3000)

# Seed demo admin, 15 physicians, and 68 patients across the past 90 days
npm run seed

# Verify MongoDB index execution plans (IXSCAN vs COLLSCAN)
npm run verify-indexes

# Start the Express development server on http://localhost:5000
npm run dev
```

### 3. Configure & Start the Frontend (`DoctorTrack-client-side`)
```bash
cd ../DoctorTrack-client-side
npm install
cp .env.example .env.local
# Set NEXT_PUBLIC_API_URL=http://localhost:5000 and API_INTERNAL_URL=http://localhost:5000

# Start the Next.js portal on http://localhost:3000
npm run dev
```

### Demo Credentials
- **Email:** `admin@doctortrack.com`
- **Password:** `Admin@123`

---

## System Architecture

```text
+-----------------------------------+        RESTful JSON / JWT        +-----------------------------------------+
|   DoctorTrack-client-side         |  <============================>  |   DoctorTrack-server-side               |
|   Next.js App Router + Tailwind   |   Authorization: Bearer <jwt>    |   Express + TypeScript + Helmet         |
|   TanStack Query v5 + URL State   |   + HttpOnly Session Cookie      |   Compression + RateLimit + CORS          |
|   Cmd+K Palette & Optimistic UI   |                                  |   Zod Validation + JWT Auth Middleware  |
+-----------------------------------+                                  +--------------------+--------------------+
                                                                                            |
                                                                                            v
                                                                       +-----------------------------------------+
                                                                       |   MongoDB + Mongoose                    |
                                                                       |   - Compound & Text Indexes             |
                                                                       |   - $lookup + $facet Pagination         |
                                                                       |   - $unionWith + $facet Analytics       |
                                                                       +-----------------------------------------+
```

### Key API Endpoints
- `GET /api/health` — Service health probe
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` — Rate-limited JWT + cookie authentication
- `GET /api/search?q=...` — Lightweight indexed autocomplete returning top 5 doctors & top 5 patients
- `GET /api/doctors`, `POST /api/doctors`, `GET /api/doctors/:id`, `PATCH /api/doctors/:id`
- `DELETE /api/doctors/:id?targetDoctorId=...` or `?cascade=true` — Safe physician deletion preventing orphaned patients (`409` if patients remain without reassignment/cascade)
- `POST /api/doctors/:id/patients`, `DELETE /api/doctors/:id/patients/:patientId`
- `GET /api/patients`, `POST /api/patients`, `PATCH /api/patients/:id`, `DELETE /api/patients/:id`
- `GET /api/dashboard/analytics?range=30d` — Single MongoDB `$unionWith` + `$facet` aggregation endpoint (`7d`, `30d`, `90d`, `all`) including `recentActivity`

---

## Technical Decisions

### 1. Why TanStack Query + URL Query State over Redux
In the paired frontend (`DoctorTrack-client-side`), server data is managed with **TanStack Query v5** rather than Redux. Directory tables, doctor detail pages, `Cmd/Ctrl+K` search results, and analytics dashboards represent server-owned state; TanStack Query provides `keepPreviousData` zero-flicker pagination, hover/next-page prefetching, and optimistic inline status updates with automatic rollback. Storing active filters in URL search parameters ensures filtered views stay bookmarkable and survive reloads.

### 2. Why MongoDB Compound Indexing & Aggregation Pipelines
Instead of issuing N+1 queries to compute doctor patient counts or running separate queries per dashboard chart, the server leverages MongoDB indexes and aggregation pipelines:
- **Compound & Text Indexes:** `{ createdAt: -1 }`, `{ specialization: 1, createdAt: -1 }`, `{ doctorId: 1, createdAt: -1 }`, and `{ condition: 1, createdAt: -1 }` accelerate filtered directory scans and date-range queries.
- **Single-Endpoint Analytics (`GET /api/dashboard/analytics`):** Combines `Doctor` and `Patient` collections via `$unionWith` and executes `$facet` to compute KPI totals, 30-day admission trend deltas, daily registration timelines, ranked physician workloads, condition/status distributions, and the latest 6 clinical activity events in a single database round-trip.

### Performance & UX Highlights
- **Index Verification Benchmark (`npm run verify-indexes`):**
  Running `npm run verify-indexes` executes `.explain('executionStats')` against live MongoDB collections and prints `WinningStage`, `IndexUsed`, `KeysExamined`, `DocsExamined`, and `ExecTimeMs`, verifying `IXSCAN` / `TEXT_OR` index usage rather than `COLLSCAN`:
  ```text
  Query                                   WinningStage  IndexUsed                     DocsExamined  ExecTimeMs
  Doctors by specialization + createdAt   IXSCAN        specialization_1_createdAt_-1 0-5           < 5ms
  Doctors text search ("Cardiology")      TEXT_OR       doctor_search_text_idx        0-5           < 5ms
  Patients by condition + createdAt       IXSCAN        condition_1_createdAt_-1      0-10          < 5ms
  Patients admitted in last 30 days       IXSCAN        createdAt_-1                  0-20          < 5ms
  Patients by doctorId + createdAt        IXSCAN        doctorId_1_createdAt_-1       0-10          < 5ms
  ```
- **Safe Referential Integrity:** `DELETE /api/doctors/:id` refuses silent orphaning (`409 Conflict`) unless the caller explicitly reassigns patients via `targetDoctorId` or confirms `?cascade=true`.

---

## Visual Evidence

Desktop and mobile UI previews are documented in the companion frontend repository:
- See [`DoctorTrack-client-side/README.md`](https://github.com/hydro1d/DoctorTrack-client-side#visual-evidence)

| Artifact | Status Placeholder |
| :--- | :--- |
| **API Integration Test Suite (`npm test`)** | `![Backend Vitest Integration Output](./docs/screenshots/api-tests.png)` |
| **MongoDB Index Verification (`npm run verify-indexes`)** | `![Index Verification Output](./docs/screenshots/verify-indexes.png)` |
