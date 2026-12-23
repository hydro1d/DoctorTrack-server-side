# DoctTrackAppoint — Multi-Role Healthcare API (`DoctorTrack-server-side`)

> Companion Frontend Repository: [DoctorTrack-client-side](https://github.com/hydro1d/DoctorTrack-client-side)

---

## 1. Project Overview & Problem Statement

**DoctTrackAppoint** is a full-stack healthcare appointment booking and clinic management platform serving **Patients**, **Doctors**, and **Administrators**.

### Problem Statement
Outpatient clinics struggle with double-booked appointment slots, unverified consultation fee payments, and insecure single-role admin panels that lack self-service workflows for patients and physicians. `DoctorTrack-server-side` addresses this with a strict RESTful API powered by Express, TypeScript, Zod, and MongoDB—enforcing cryptographic JWT authentication, role-based access control, transaction-safe slot locking, SSLCommerz server-to-server payment validation, and single-round-trip MongoDB aggregations.

---

## 2. Project Objectives

- Enforce strict **Patient**, **Doctor**, and **Admin** authorization across every private endpoint with live `isBlocked` verification.
- Provide complete CRUD and server-side search, filtering, sorting, and pagination across doctors, appointments, clinical patients, users, and payments.
- Prevent slot collisions with dynamic availability generation (`GET /api/doctors/:id/slots`) and partial unique indexing on `{ doctorId, appointmentDate, timeSlot }`.
- Integrate **SSLCommerz** sandbox checkout with server-side `validatorserverAPI.php` verification.
- Preserve existing Admin Dashboard analytics (`GET /api/dashboard/analytics`), global search (`GET /api/search`), and clinical directory APIs without breaking contracts.

---

## 3. Available User Roles & Permissions

- **Patient (`patient`):** Register via email/password or Google OAuth, browse/filter available doctors & time slots, book consultations, initiate/verify SSLCommerz payments, view personal appointment & payment history, cancel eligible appointments, and edit personal profile.
- **Doctor (`doctor`):** Access `/api/doctor-portal/overview` metrics, manage weekly availability windows & consultation fees (`/api/doctor-portal/profile`), approve or decline assigned patient requests with clinical notes, and mark approved visits as completed.
- **Admin (`admin`):** Full clinic analytics (`GET /api/dashboard/analytics`), clinical Doctor & Patient CRUD (`/api/doctors`, `/api/patients`), platform user governance (`GET /api/admin/users`, `PATCH /api/admin/users/:id/role`, `PATCH /api/admin/users/:id/block`), global appointment management, and payment transaction monitoring.

---

## 4. Main Features

- JWT + `bcryptjs` authentication, `.strict()` patient registration, Google OAuth 2.0 login flow, and blocked-account protection.
- Dynamic physician schedule slot generator rejecting unavailable days and past time slots.
- State-machine enforced appointment status transitions (`Pending`, `Payment Pending`, `Paid`, `Approved`, `Declined`, `Completed`, `Cancelled`, `Refunded`).
- SSLCommerz initiation, success/fail/cancel redirects, IPN webhook, and Validation API verification.
- Single-query MongoDB `$unionWith` + `$facet` clinic analytics + index execution plan verifier (`npm run verify-indexes`).

---

## 5. Technology Stack

- **Runtime & Framework:** Node.js `v20+`, Express, TypeScript
- **Database & ODM:** MongoDB, Mongoose (Compound, Text, and Partial Unique Indexes)
- **Validation & Security:** Zod, `jsonwebtoken`, `bcryptjs`, `helmet`, `compression`, `cors`, `express-rate-limit`
- **Testing:** Vitest, Supertest, `mongodb-memory-server`

---

## 6. Frontend & Backend Architecture

```text
+------------------------------------------+      HTTPS / JSON + JWT      +----------------------------------------------+
|  DoctorTrack-client-side (Next.js 15)    |  <========================>  |  DoctorTrack-server-side (Express + TS)      |
|  - Edge middleware.ts role gate          |   Authorization: Bearer      |  - Helmet, CORS, Compression, Rate Limit     |
|  - Same-origin /api/auth/* cookie proxy  |   + Same-origin dt_session   |  - authenticate & authorize(...) middleware  |
|  - TanStack Query v5 + URL query state   |                              |  - Zod schema validation + Error handler     |
+------------------------------------------+                              +-----------------------+----------------------+
                                                                                                  |
                                                                                                  v
                                                                          +----------------------------------------------+
                                                                          |  MongoDB + Mongoose                          |
                                                                          |  - Users, Doctors, Patients                  |
                                                                          |  - Appointments (Partial Unique Slot Index)  |
                                                                          |  - Payments (SSLCommerz Verified Records)    |
                                                                          +----------------------------------------------+
```

---

## 7. Database Structure

- **User:** `name`, `email` (unique), `password` (`select: false`), `role`, `isBlocked`, `authProvider`, `googleId`, `phone`, `age`, `gender`, `doctorProfileId`.
- **Doctor:** `userId` (unique sparse), `name`, `specialization`, `hospital`, `phone`, `email` (unique), `bio`, `experienceYears`, `consultationFee`, `currency`, `isAvailable`, `availability[]`.
- **Patient:** `name`, `age`, `gender`, `phone`, `email`, `condition`, `status`, `notes`, `doctorId`.
- **Appointment:** `patientUserId`, `doctorId`, `appointmentDate`, `timeSlot`, `slotStartAt`, `reason`, `notes`, `doctorNotes`, `consultationFee`, `currency`, `status`, `paymentStatus`, `cancelledBy`, `cancellationReason`. Partial unique index prevents duplicate active bookings per `(doctorId, appointmentDate, timeSlot)`.
- **Payment:** `appointmentId`, `patientUserId`, `doctorId`, `tranId` (unique), `valId`, `bankTranId`, `cardType`, `amount`, `currency`, `gateway`, `status`, `verifiedAt`, `gatewayResponse`.

---

## 8. API Overview

| Group | Endpoints |
| :--- | :--- |
| **Health** | `GET /api/health` |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/auth/profile`, `GET /api/auth/google`, `GET /api/auth/google/callback` |
| **Doctors & Slots** | `GET /api/doctors`, `GET /api/doctors/:id`, `GET /api/doctors/:id/slots`, `POST /api/doctors`, `PATCH /api/doctors/:id`, `DELETE /api/doctors/:id` |
| **Clinical Roster** | `POST /api/doctors/:id/patients`, `DELETE /api/doctors/:id/patients/:patientId`, `GET/POST /api/patients`, `PATCH/DELETE /api/patients/:id` |
| **Appointments** | `POST /api/appointments`, `GET /api/appointments`, `GET /api/appointments/:id`, `PATCH /api/appointments/:id/status`, `DELETE /api/appointments/:id` |
| **Payments** | `POST /api/payments/initiate`, `POST\|GET /api/payments/sslcommerz/success\|fail\|cancel`, `POST /api/payments/sslcommerz/ipn`, `POST /api/payments/verify/:tranId`, `GET /api/payments` |
| **Doctor Portal** | `GET /api/doctor-portal/overview`, `PATCH /api/doctor-portal/profile` |
| **Admin** | `GET /api/admin/users`, `PATCH /api/admin/users/:id/role`, `PATCH /api/admin/users/:id/block`, `GET /api/dashboard/analytics`, `GET /api/search` |

---

## 9. Authentication & JWT Implementation

- JWTs (`HS256`) carry `{ sub, email, role }`.
- Every protected route runs `authenticate`, which verifies the JWT, loads the user from MongoDB, rejects blocked users (`403 Forbidden`), and ensures `role` reflects the live database document rather than stale client claims.
- Role escalation prevention: `/api/auth/register` uses `.strict()` Zod validation (disallowing `role`, `isBlocked`, or `doctorProfileId` fields), and Admins cannot self-demote or self-block via `/api/admin/users/:id/*`.

---

## 10. Token Storage Decision & Security Explanation

Because frontend and backend deployments run across separate origins, the frontend exchanges server-issued JWTs through same-origin Next.js Route Handlers (`/api/auth/login`, `/api/auth/register`, `/api/auth/oauth-callback`) into an **`HttpOnly`, `SameSite=Lax`, `Secure` (production) cookie (`dt_session`)** while keeping the runtime bearer token exclusively in memory (Zustand) for cross-origin API calls. This ensures `middleware.ts` protects private routes reliably, avoids `localStorage` token exposure to XSS, and keeps every API request server-verified against live MongoDB roles.

---

## 11. Payment Gateway Integration

`src/controllers/payment.controller.ts` integrates **SSLCommerz** sandbox APIs:
1. Initiates payment sessions on `https://sandbox.sslcommerz.com/gwprocess/v4/api.php`.
2. Receives gateway callbacks (`success`, `fail`, `cancel`, `ipn`) and immediately calls SSLCommerz's Validation API (`https://sandbox.sslcommerz.com/validatorserverAPI.php`) to confirm `VALID` / `VALIDATED` status, matching `amount` and `currency`.
3. Never trusts redirect query parameters or client-side calls alone; updates `Payment` and `Appointment` records consistently and handles duplicate/concurrent callback notifications safely.

---

## 12. Environment Variable Configuration

See `.env.example` (never commit real `.env` secrets):

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/doctortrack
JWT_SECRET=replace-with-strong-random-secret
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:3000
SERVER_URL=http://localhost:5000

GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_CALLBACK_URL=http://localhost:5000/api/auth/google/callback

SSLCOMMERZ_STORE_ID=your-sandbox-store-id
SSLCOMMERZ_STORE_PASSWD=your-sandbox-store-password
SSLCOMMERZ_IS_SANDBOX=true
```

---

## 13. Local Installation & Setup Instructions

```bash
git clone https://github.com/hydro1d/DoctorTrack-server-side.git
cd DoctorTrack-server-side
npm install
cp .env.example .env

# Seed database with Admin, Doctor, Patient users, 15 doctors, 68 patients, and sample bookings
npm run seed

# Verify MongoDB IXSCAN index usage
npm run verify-indexes

# Run integration tests (Vitest + Supertest + mongodb-memory-server)
npm test

# Start development server
npm run dev
```

---

## 14. Deployment Links

- **Live Backend API (Render):** `https://doctortrack-server-side.onrender.com/` (Build: `npm install && npm run build`, Start: `npm run start`)
- **Live Frontend (Vercel):** `https://doctor-track.vercel.app/`
- **Backend Repository:** `https://github.com/hydro1d/DoctorTrack-server-side`
- **Frontend Repository:** `https://github.com/hydro1d/DoctorTrack-client-side`

---

## 15. Demo Credentials

Seeded via `npm run seed`:
- **Admin:** `admin@doctortrack.com` / `Admin@123`
- **Doctor:** `doctor@doctortrack.com` / `Doctor@123`
- **Patient:** `patient@doctortrack.com` / `Patient@123`

---

## 16. Important Design Decision

### Compound Partial Indexing + State-Machine Transition Guards
Preventing double-booking requires concurrency safety rather than a naive `findOne` before `create`. **DoctTrackAppoint** combines a MongoDB partial unique index on `{ doctorId: 1, appointmentDate: 1, timeSlot: 1 }` (active for `Pending`, `Payment Pending`, `Paid`, and `Approved`) with an explicit backend status-transition table and actor ownership validator in `appointment.controller.ts`. Race conditions are caught cleanly at the storage engine (`409 Conflict`), while terminal transitions (`Declined`, `Cancelled`) automatically release slots for subsequent bookings.
