# SatyaVote AI: College Project Code Explanation & Viva Guide

**Project Title:** SatyaVote AI — AI-Assisted Election Information Verification Platform  
**Target Academic Courses:**
- **INT252:** Web App Development with React.js
- **INT257:** Modern Web Application Development using Next.js  
**Technology Stack:** Pure JavaScript (ES6+), React 19, Next.js 16 (App Router), Tailwind CSS, Prisma ORM, SQLite (`dev.db`), NextAuth.js v5

---

## 1. Project Overview & Problem Statement

### What is SatyaVote AI?
During general and state elections, false information and viral rumors spread rapidly across social media—such as claims that voters without a physical voter card cannot vote, false claims about EVM machine tampering via Wi-Fi/Bluetooth, and incorrect polling hours.

**SatyaVote AI** is a **Human-in-the-Loop (HITL)** election verification platform. It allows citizens to submit claims, provides an instant automated preliminary fact-check based on official Election Commission of India (ECI) rules (or Google Gemini AI), and routes claims to accredited human reviewers for final verification before publishing them to an open public database.

---

## 2. Four Team Modules & Responsibilities

The project is structured into four distinct, cohesive modules designed so every team member can easily explain their code during college evaluations:

| Module | Module Name | Team Member | Primary Files | Main Responsibilities |
| :--- | :--- | :--- | :--- | :--- |
| **Module 1** | **Authentication, RBAC & Admin Management** | **Vaishnavi** | `auth.js`<br>`auth.config.js`<br>`middleware.js`<br>`lib/security/rbac.js`<br>`app/(auth)/login/page.jsx`<br>`app/(admin)/admin/page.jsx`<br>`app/api/admin/**` | User credentials login/logout via NextAuth v5, role checks (`SUBMITTER`, `REVIEWER`, `ADMIN`), route protection middleware, admin dashboard, user role management, source allowlist, and audit logs. |
| **Module 2** | **Claim Submission & Ingestion** | **Sushmita** | `app/(public)/submit/page.jsx`<br>`app/(public)/result/[id]/page.jsx`<br>`app/api/submissions/route.js`<br>`app/api/submissions/[id]/route.js`<br>`lib/security/ssrf.js`<br>`lib/security/rate-limit.js` | Citizen intake form supporting text, news URLs, and images; client-side & server-side validation with Zod, SSRF protection against malicious internal URLs, IP rate limiting, and live pipeline status polling. |
| **Module 3** | **Basic AI-Assisted Claim Analysis** | **Vedant** | `lib/pipeline/orchestrator.js`<br>`app/api/pipeline/run/route.js` | Preliminary claim analysis using official Election Commission of India (ECI) fact-checking rules or optional Google Gemini API; generates preliminary verdicts (`SUPPORTED`, `CONTRADICTED`, `MISLEADING`, `UNVERIFIED`), confidence scores, and grounded evidence citations. |
| **Module 4** | **Human Review, Public Claims & Reporting** | **Ayush** | `app/(reviewer)/reviewer/page.jsx`<br>`app/(reviewer)/reviewer/claim/[id]/page.jsx`<br>`app/(public)/claims/page.jsx`<br>`app/(public)/claims/[id]/page.jsx`<br>`app/(public)/analytics/page.jsx`<br>`lib/reviewer/service.js`<br>`lib/analytics/stats.js` | Reviewer triage desk for adjudicating claims (`APPROVE`, `OVERRIDE`, `ESCALATE`); public searchable catalog of certified debunks; live analytics dashboard with real-time database counts. |

---

## 3. Simplified Project Architecture & Data Flow

```
   [Citizen / User]
          │
          ▼ (Module 2: Submit Form)
   POST /api/submissions  ──► Validates Input (Zod) & Stores in SQLite (Status: RECEIVED)
          │
          ▼ (Module 3: Automated Analysis)
   lib/pipeline/orchestrator.js ──► Evaluates Claim (ECI Rules or Gemini API)
                                ──► Generates Preliminary Verdict & Evidence
                                ──► Updates Status: AI_SUGGESTED
          │
          ▼ (Module 4: Reviewer Queue)
   GET /api/reviewer/queue ──► Reviewer inspects claim & AI reasoning
          │
          ▼ (Module 4: Human Adjudication)
   POST /api/reviewer/claims/[id]/adjudicate ──► APPROVE or OVERRIDE (with note)
                                             ──► Updates Status: PUBLISHED
          │
          ▼ (Module 4: Public Catalog)
   GET /api/claims ──► Anyone can search & read certified published claims!
```

---

## 4. Simplified Folder Structure

```
satyavote-ai/
├── app/
│   ├── (admin)/
│   │   └── admin/page.jsx              # Module 1: Admin management dashboard
│   ├── (auth)/
│   │   └── login/page.jsx              # Module 1: Multi-role credentials login
│   ├── (public)/
│   │   ├── analytics/page.jsx          # Module 4: Live reporting & statistics
│   │   ├── claims/
│   │   │   ├── page.jsx                # Module 4: Public searchable claim catalog
│   │   │   └── [id]/page.jsx           # Module 4: Individual claim detail page
│   │   ├── methodology/page.jsx        # Public verification methodology
│   │   ├── result/[id]/page.jsx        # Module 2: Submission status stepper
│   │   └── submit/page.jsx             # Module 2: Citizen claim submission form
│   ├── (reviewer)/
│   │   └── reviewer/
│   │       ├── page.jsx                # Module 4: Reviewer triage queue
│   │       └── claim/[id]/page.jsx     # Module 4: Adjudication desk
│   ├── api/
│   │   ├── admin/                      # Module 1: Admin APIs (users, sources, audits)
│   │   ├── analytics/                  # Module 4: Analytics data endpoint
│   │   ├── auth/[...nextauth]/         # Module 1: NextAuth route handler
│   │   ├── claims/                     # Module 4: Public claims search endpoint
│   │   ├── pipeline/run/               # Module 3: Pipeline trigger endpoint
│   │   ├── reviewer/                   # Module 4: Reviewer queue & adjudication APIs
│   │   └── submissions/                # Module 2: Submission CRUD endpoints
│   ├── globals.css                     # Tailwind CSS styling
│   ├── layout.jsx                      # Root application layout with Navbar & Footer
│   ├── page.jsx                        # Minimal public homepage (introduction & Login to Continue CTA)
│   └── unauthorized/page.jsx           # 403 Forbidden access denied page
├── components/
│   ├── analytics/                      # Modular chart & statistics cards
│   ├── footer.jsx                      # Minimal footer with platform title & academic disclaimer
│   └── navbar.jsx                      # Clean navigation bar (role-gated menu & login/logout actions)
├── lib/
│   ├── ai/
│   │   └── schemas.js                  # Zod validation schemas
│   ├── analytics/
│   │   └── stats.js                    # Live statistics aggregation logic
│   ├── db/
│   │   └── prisma.js                   # Prisma Client singleton
│   ├── i18n/                           # Multilingual translations (English, Hindi, Punjabi)
│   ├── pipeline/
│   │   └── orchestrator.js             # Module 3: Simplified claim analysis engine
│   ├── reviewer/
│   │   ├── schemas.js                  # Reviewer validation schemas
│   │   └── service.js                  # Reviewer queue & adjudication transactions
│   └── security/
│       ├── rate-limit.js               # In-memory sliding window rate limiter
│       ├── rbac.js                     # Module 1: Role check & guard helpers
│       └── ssrf.js                     # SSRF filter blocking private/loopback IPs
├── prisma/
│   ├── schema.prisma                   # Simplified SQLite database schema
│   └── seed.js                         # Database seeder with demo accounts & claims
├── tests/
│   ├── rbac.test.js                    # Module 1 test suite
│   ├── submissions.test.js             # Module 2 test suite
│   ├── analysis.test.js                # Module 3 test suite
│   └── reviewer.test.js                # Module 4 test suite
├── auth.config.js                      # NextAuth configuration & route callbacks
├── auth.js                             # NextAuth setup with Credentials provider
├── middleware.js                       # Next.js Route Guard middleware
├── package.json                        # Project dependencies and npm scripts
└── .env                                # Local environment configuration (SQLite)
```

---

## 5. Course Syllabus Concepts Used

### INT252: Web App Development with React.js

| React Concept | Where It Is Used | Code Explanation |
| :--- | :--- | :--- |
| **Functional Components** | All pages in `app/**` & `components/**` | Modern React components declared using `export default function ComponentName()`. |
| **JSX Syntax** | Every UI file | Embedding HTML-like markup directly inside JavaScript functions. |
| **Props & Component Reusability** | `components/navbar.jsx`, `components/analytics/**` | Passing data (e.g. `user`, `stats`) from parent components to child UI elements. |
| **useState Hook** | `app/(public)/submit/page.jsx`, `app/(auth)/login/page.jsx` | Managing local component state for form inputs (`email`, `rawText`, `activeTab`, `loading`, `error`). |
| **useEffect Hook** | `app/(public)/claims/page.jsx`, `app/(public)/result/[id]/page.jsx` | Triggering side-effects on mount (fetching claims, setting up polling intervals). |
| **Controlled Forms** | `app/(public)/submit/page.jsx` | React controls input values via `value={rawText}` and `onChange={(e) => setRawText(e.target.value)}`. |
| **Conditional Rendering** | `app/(public)/result/[id]/page.jsx`, `components/navbar.jsx` | Showing loading spinners, error messages, and role badges with `&&` and ternary `? :` operators. |
| **Fetch API & Async/Await** | `app/(auth)/login/page.jsx`, `app/(public)/submit/page.jsx` | Communicating with Next.js REST API endpoints using native `fetch()`. |
| **Tailwind CSS Styling** | `app/globals.css` and all component class names | Utility-first responsive CSS styling with dark mode support. |

---

### INT257: Modern Web Application Development using Next.js

| Next.js Concept | Where It Is Used | Code Explanation |
| :--- | :--- | :--- |
| **App Router** | `app/` folder structure | Next.js directory-based routing convention. |
| **File-Based Routing** | `app/claims/page.jsx`, `app/submit/page.jsx` | Files named `page.jsx` automatically create browser routes like `/claims` and `/submit`. |
| **Dynamic Routes** | `app/(public)/claims/[id]/page.jsx` | URL parameter matching using folder name `[id]`. |
| **Server Components** | `app/page.jsx`, `app/(public)/claims/[id]/page.jsx` | Async components executing on the server with direct database access. |
| **Client Components** | Files starting with `"use client";` | Interactive components utilizing browser events and React hooks. |
| **Route Handlers** | `app/api/**/route.js` | Backend REST API endpoints implementing `export async function GET/POST/PATCH/DELETE()`. |
| **Route Protection (Middleware)** | `middleware.js`, `auth.config.js` | Intercepting incoming requests and redirecting unauthenticated or unauthorized users. |
| **Role-Based Access Control** | `lib/security/rbac.js` | Enforcing role permissions (`SUBMITTER`, `REVIEWER`, `ADMIN`) on server endpoints. |
| **Database ORM (Prisma)** | `prisma/schema.prisma`, `lib/db/prisma.js` | Type-safe database queries and migrations targeting SQLite (`dev.db`). |
| **Environment Variables** | `.env` | Storing sensitive values such as `DATABASE_URL` and `AUTH_SECRET`. |

---

## 6. How the Four Modules Communicate

```mermaid
sequenceDiagram
    actor Citizen as Citizen (Module 2)
    participant SubAPI as /api/submissions (Module 2)
    participant Pipe as Orchestrator (Module 3)
    participant DB as SQLite Database
    actor Reviewer as Reviewer (Module 4)
    participant RevAPI as /api/reviewer/claims (Module 4)
    actor Public as Public Citizen (Module 4)

    Citizen->>SubAPI: POST /api/submissions (Claim Text)
    SubAPI->>DB: Save Submission (status: RECEIVED)
    SubAPI->>Pipe: runVerificationPipeline(submissionId)
    Pipe->>Pipe: Analyze against ECI Rules / Gemini
    Pipe->>DB: Save Claim & Grounding Evidence
    Pipe->>DB: Update Submission status: AI_SUGGESTED
    
    Reviewer->>RevAPI: GET /api/reviewer/queue
    RevAPI->>Reviewer: Return pending claims list
    Reviewer->>RevAPI: POST /adjudicate (action: APPROVE, notes)
    RevAPI->>DB: Update Claim finalVerdict & status: PUBLISHED
    
    Public->>DB: GET /api/claims
    DB->>Public: Display certified public fact-checks
```

1. **Intake to Storage:** Module 2 receives the citizen claim via `/submit` and saves a `Submission` record in SQLite.
2. **Storage to Analysis:** Module 2 invokes Module 3's `runVerificationPipeline(submissionId)` in `lib/pipeline/orchestrator.js`.
3. **Analysis to Evidence:** Module 3 analyzes the text against official ECI regulations, creates a `Claim` record with preliminary verdict (`SUPPORTED` or `CONTRADICTED`), attaches grounded `Evidence`, and marks the submission as `AI_SUGGESTED`.
4. **Queue to Human Review:** Module 4 displays the claim in the `/reviewer` queue. The reviewer inspects the claim, reads the AI reasoning, and submits an adjudication decision (`APPROVE` or `OVERRIDE`).
5. **Certification to Public:** Once approved, the claim's `finalVerdict` and `publishedAt` are saved. Module 4's public database (`/claims`) immediately makes it visible to all citizens.

---

## 7. Viva Questions & Answers for Team Members

### Module 1: Authentication, RBAC & Admin (Vaishnavi)

**Q1: What authentication strategy does the platform use?**  
**A:** We use **NextAuth.js v5 (Auth.js)** with the **Credentials Provider** and **JWT session strategy**. Users authenticate using email and password, which are verified against bcrypt salted hashes stored in SQLite.

**Q2: How is Role-Based Access Control (RBAC) enforced?**  
**A:** RBAC is enforced on two layers:
1. **Edge/Route Layer:** `middleware.js` and `auth.config.js` inspect the JWT token. If an unauthenticated user or non-admin attempts to access `/admin`, they are redirected to `/login` or `/unauthorized`.
2. **API Handler Layer:** Route handlers call `enforceRbac(["ADMIN"])` from `lib/security/rbac.js`. It checks the session role and returns HTTP 401 (Unauthorized) or HTTP 403 (Forbidden) if privileges are insufficient.

**Q3: How does the Admin manage user roles?**  
**A:** In `/admin`, the admin can view all registered users and change their role (`SUBMITTER`, `REVIEWER`, `ADMIN`) via a `PATCH /api/admin/users/[id]/role` request. The API includes a safety check that prevents demoting the last active administrator.

---

### Module 2: Claim Submission & Ingestion (Sushmita)

**Q1: How does the submission form work in React?**  
**A:** In `app/(public)/submit/page.jsx`, we use React's `useState` hook to manage form inputs (`activeTab`, `rawText`, `url`, `language`) as controlled components. When the citizen clicks Submit, `handleSubmit` sends a `POST` request to `/api/submissions`.

**Q2: How do you validate inputs on the client and server?**  
**A:** We use **Zod** (`lib/ai/schemas.js`). The schema enforces that text submissions must be at least 5 characters long and LINK submissions must contain a valid URL. If validation fails, the API returns HTTP 400 with a descriptive error message.

**Q3: What security protections are applied to user submissions?**  
**A:** 
1. **SSRF Guard (`lib/security/ssrf.js`):** Blocks submission of dangerous internal URLs (e.g. `localhost`, `127.0.0.1`, cloud metadata endpoints `169.254.169.254`).
2. **Rate Limiting (`lib/security/rate-limit.js`):** Enforces a limit (e.g. 15 submissions per minute) using an in-memory sliding window to prevent spam and denial-of-service.

---

### Module 3: Basic Claim Analysis (Vedant)

**Q1: How does the preliminary claim analysis work?**  
**A:** In `lib/pipeline/orchestrator.js`, the pipeline analyzes the claim text. If a `GEMINI_API_KEY` is provided, it calls Google Gemini via REST API to receive a structured verdict. If no API key is provided, it matches the text against official **Election Commission of India (ECI)** guidelines (e.g. voter ID rules, EVM standalone facts, polling queue rules).

**Q2: What preliminary verdicts can be generated?**  
**A:** Four advisory verdicts:
- `SUPPORTED`: The claim matches official statutory rules (e.g. 85+ home voting, queue closing rights).
- `CONTRADICTED`: The claim is debunked by official rules (e.g. claiming physical voter ID is strictly mandatory).
- `MISLEADING`: The claim takes a real event out of context.
- `UNVERIFIED`: The claim cannot be automatically determined and requires manual fact-checking.

**Q3: Why doesn't the AI make the final publishing decision directly?**  
**A:** Because this is an election verification system where accuracy is critical. AI is used strictly for **preliminary screening and evidence retrieval**. Under our Human-in-the-Loop (HITL) model, an accredited human reviewer must review and certify the verdict before it appears in the public database.

---

### Module 4: Human Review, Public Claims & Reporting (Ayush)

**Q1: What happens on the Reviewer Desk (`/reviewer`)?**  
**A:** The reviewer sees a queue of submissions with status `AI_SUGGESTED`. When they click a claim, they inspect the statement, the AI's preliminary verdict, and the attached official evidence citations. They can then click **APPROVE** (to accept the AI verdict) or **OVERRIDE** (to change the verdict and enter a mandatory explanation note).

**Q2: How does the public claims library ensure transparency?**  
**A:** In `app/(public)/claims/page.jsx`, only claims where `finalVerdict` and `publishedAt` are not null are queried. Citizens can search by keywords and filter by verdict (`CONTRADICTED`, `SUPPORTED`, `MISLEADING`) to see verified election facts.

**Q3: How does the Analytics dashboard work?**  
**A:** In `lib/analytics/stats.js` and `app/(public)/analytics/page.jsx`, the system aggregates live database counts: total citizen submissions, verified claims, verdict distributions, and topic breakdowns.

---

## 8. Summary of Demo Accounts for Testing

| Role | Email | Password | Allowed Access |
| :--- | :--- | :--- | :--- |
| **Citizen (SUBMITTER)** | `submitter@electionverify.org` | `Submitter@123` | Can submit claims on `/submit` and view submission status |
| **ECI Reviewer (REVIEWER)** | `reviewer@electionverify.org` | `Reviewer@123` | Can access `/reviewer` queue and adjudicate claims |
| **Chief Admin (ADMIN)** | `admin@electionverify.org` | `Admin@123` | Has full access to `/admin`, `/reviewer`, and user role management |
