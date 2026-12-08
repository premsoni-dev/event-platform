# Gather: Event Management & Registration Platform

> A full-stack web application where organizations sign up, create events, publish a public landing page for each event, collect attendee registrations, and manage everything from one dashboard.

**Stack:** React 18 · Vite · React Router · Node.js · Express · MySQL 8 · JWT · bcrypt

---

## Table of Contents

1. [The Problem](#1-the-problem)
2. [What the Product Does](#2-what-the-product-does)
3. [User Journeys](#3-user-journeys)
4. [System Architecture](#4-system-architecture)
5. [Tech Stack and Why I Chose It](#5-tech-stack-and-why-i-chose-it)
6. [Project Structure](#6-project-structure)
7. [Database Design](#7-database-design)
8. [Backend Deep Dive](#8-backend-deep-dive)
9. [Frontend Deep Dive](#9-frontend-deep-dive)
10. [API Reference](#10-api-reference)
11. [Security Model](#11-security-model)
12. [Key Engineering Decisions and Trade-offs](#12-key-engineering-decisions-and-trade-offs)
13. [Known Limitations (Honest Assessment)](#13-known-limitations-honest-assessment)
14. [How I Would Scale This](#14-how-i-would-scale-this)
15. [Running Locally](#15-running-locally)
16. [Deployment](#16-deployment)
17. [Roadmap](#17-roadmap)
18. [Interview Counter-Questions and Answers](#18-interview-counter-questions-and-answers)

---

## 1. The Problem

Small organizations such as communities, colleges, startups and meetup groups run events all the time, but their tooling is usually messy: a Google Form for signups, a spreadsheet for the attendee list, a WhatsApp message for the "landing page", and no protection against over-booking or duplicate signups.

The goal of this project is to replace that patchwork with **one place** where an organizer can:

- create an event once,
- share one public link,
- let attendees register without needing an account,
- and see who is coming, in real time, with capacity enforced automatically.

The brief explicitly valued *"a well-built, working core over many half-done features"*, so I deliberately kept the scope tight and put the engineering effort into correctness (auth, data isolation, capacity and duplicate protection) rather than adding many shallow features.

---

## 2. What the Product Does

| Capability | Description |
|---|---|
| **Organization workspaces** | Each organization registers an account. All of its data is isolated from every other organization. |
| **Authentication** | Email and password sign-up/sign-in, passwords hashed with bcrypt, stateless JWT sessions valid for 7 days. |
| **Event creation** | Title, description, venue, start/end date-time, optional capacity, and an initial status (draft or published). |
| **Draft → Published lifecycle** | Drafts are private. Publishing makes the event reachable at a public URL. Unpublishing hides it again instantly. |
| **Public landing page** | `/event/:slug` shows the event, the organizer's name, spots remaining, and a registration form. No login required. |
| **Attendee registration** | Name, email and optional phone. Duplicate emails per event are rejected, and full events refuse new signups. |
| **Dashboard** | Total events, published count, total registrations, client-side search, and per-event actions (copy link, publish/unpublish, view attendees, delete). |
| **Attendee list** | A table of everyone registered for an event, newest first. |
| **Operational basics** | Health-check endpoint, rate limiting, security headers, centralized error handling. |

---

## 3. User Journeys

### Organizer

```
Sign up (org name, name, email, password)
   → lands on Dashboard (empty state: "Your first event is waiting")
   → Create event (draft or publish immediately)
   → Dashboard: Publish → Copy public link → share it anywhere
   → Attendees: watch registrations come in
   → Unpublish / Delete when the event is over
```

### Attendee

```
Opens shared link /event/ideas-in-motion-lx3k9a
   → sees title, date, venue, organizer, "N spots remaining"
   → fills name + email (+ phone)
   → gets "Registration successful" or a clear reason why not
     ("already registered", "event is full", "event not found")
```

The attendee never needs an account. That is a deliberate product decision: every extra step in a signup funnel loses people.

---

## 4. System Architecture

```mermaid
flowchart LR
    subgraph Browser
        A[React SPA<br/>Vite build]
    end
    subgraph API["Node.js / Express API"]
        M1[helmet] --> M2[CORS] --> M3[JSON body parser<br/>1 MB limit] --> M4[Rate limiter<br/>300 req / 15 min]
        M4 --> R1[/api/auth/]
        M4 --> R2[/api/events<br/>JWT protected/]
        M4 --> R3[/api/public/]
        M4 --> H[/api/health/]
    end
    subgraph DB["MySQL 8 (InnoDB)"]
        T1[(users)]
        T2[(events)]
        T3[(registrations)]
    end
    A -- "HTTPS + JSON<br/>Authorization: Bearer JWT" --> M1
    R1 & R2 & R3 & H -- "mysql2 connection pool<br/>(10 connections, prepared statements)" --> DB
```

It is a classic **three-tier architecture**:

1. **Presentation tier:** a React single-page app. It is built into static files, so it can be served from any CDN.
2. **Application tier:** a stateless Express REST API. Because sessions are JWTs rather than server memory, any number of API instances can run behind a load balancer.
3. **Data tier:** MySQL with InnoDB, which gives me ACID transactions, foreign keys and row-level locking.

The frontend and backend are **separate deployable units** that talk only over a JSON REST contract. That keeps them independently deployable and scalable, and lets a mobile app reuse the same API later.

---

## 5. Tech Stack and Why I Chose It

Choosing a stack is about trade-offs, not fashion. For each piece, here is what I picked, why, and what I considered instead.

### Frontend

| Technology | Why I chose it | Alternatives considered |
|---|---|---|
| **React 18** | Component model fits this UI well: an event row, a stat card and a form are reusable pieces. It has the largest ecosystem and hiring pool, and reviewers can read it easily. | **Next.js** would add SSR/SEO for public event pages, but it brings a server runtime and more moving parts than a 3-day assignment justifies. **Vue/Svelte** are fine, but React is the industry default. |
| **Vite** | Near-instant dev-server start and HMR (native ES modules), an optimized Rollup production build, and almost zero config. | **Create React App** is deprecated and slow. **Webpack** by hand is too much config for no gain here. |
| **React Router v6** | Declarative client-side routing with URL params (`/event/:slug`, `/events/:id/registrations`), which I need for shareable public links. | Next.js file routing, which I skipped for the reason above. |
| **React Context** (for auth) | Only one piece of global state exists: the signed-in user. Context handles that with zero dependencies. | **Redux / Zustand** would be over-engineering for a single global value. **React Query** is on the roadmap for server-state caching. |
| **Native `fetch` wrapper** (`lib/api.js`) | One 10-line function centralizes the base URL, JSON headers, the Bearer token and error normalization. No dependency is needed. | **Axios** adds interceptors I don't need yet. |
| **Lucide React** | Clean, consistent, tree-shakeable icons, so only the icons I import are shipped. | Font Awesome is heavier. |
| **Hand-written CSS** | A distinctive, polished UI with no framework lock-in and a tiny bundle. | **Tailwind** is equally valid. I chose plain CSS to keep the dependency list minimal. |

### Backend

| Technology | Why I chose it | Alternatives considered |
|---|---|---|
| **Node.js** | One language (JavaScript) across the whole stack, so I can share mental models and switch context quickly. Its non-blocking I/O suits an API that mostly waits on the database. | **Java/Spring Boot** is excellent at scale, but it means more boilerplate for an MVP. **Python/FastAPI** would also be a good fit. |
| **Express 4** | Minimal, battle-tested, and has the biggest middleware ecosystem (helmet, cors, rate-limit). It is unopinionated, so the structure is visible and easy to explain. | **NestJS** gives more structure but much more ceremony. **Fastify** is faster, but raw throughput isn't the bottleneck here. |
| **mysql2/promise** | Async/await API, a built-in **connection pool**, and **true prepared statements** via `execute()`, which is my primary SQL-injection defense. | An **ORM (Prisma/Sequelize)** would hide the SQL. I wanted explicit control over the transaction and locking logic in registration, and to be able to explain every query. |
| **jsonwebtoken** | Stateless auth: the API doesn't need a session store, so it scales horizontally. | **Server sessions + Redis** give easier revocation but need extra infrastructure. |
| **bcryptjs** (cost 12) | An industry-standard adaptive password hash. Cost 12 takes around 250 ms per hash, which is slow for attackers and acceptable for users. The pure-JS build avoids native compile issues on any host. | **argon2** is stronger on paper but needs native bindings. |
| **helmet** | Sets about 15 security headers (CSP, HSTS, X-Content-Type-Options, frameguard…) in one line. | Setting them by hand is error-prone. |
| **express-rate-limit** | A basic brute-force and abuse brake on the whole API. | An API gateway or WAF in production. |
| **dotenv** | Twelve-Factor config: secrets live in the environment, never in code. | — |

### Database

| Technology | Why I chose it | Alternatives considered |
|---|---|---|
| **MySQL 8 (InnoDB)** | The data is **inherently relational**: organization → events → registrations. I need **foreign keys with cascades**, **unique constraints** (one registration per email per event) and **ACID transactions with row locks** to enforce capacity. MySQL is also available as a managed service everywhere (AWS RDS/Aurora, PlanetScale, Railway). | **MongoDB** would push uniqueness and referential integrity into application code, and capacity checks are exactly where NoSQL eventual consistency hurts. **PostgreSQL** would be equally good; MySQL was the pragmatic choice for hosting availability. |

**In one sentence:** I picked boring, proven technology for the parts where correctness matters (relational DB, bcrypt, JWT, Express) and modern developer-experience tooling where speed of iteration matters (Vite, React).

---

## 6. Project Structure

```
event-platform/
├── database.sql                 # Schema: DB, tables, keys, indexes, constraints
├── server/                      # REST API (Node + Express)
│   ├── .env.example             # Every config variable the API needs
│   └── src/
│       ├── server.js            # App bootstrap: middleware chain, routes, 404 + error handler
│       ├── config/db.js         # mysql2 connection pool (single shared instance)
│       ├── middleware/auth.js   # JWT verification → req.user
│       └── routes/
│           ├── auth.js          # POST /register, POST /login
│           ├── events.js        # Organizer CRUD + attendee list (all JWT-protected)
│           └── public.js        # Public event view + attendee registration
└── client/                      # SPA (React + Vite)
    ├── index.html
    ├── vite.config.js
    └── src/
        ├── main.jsx             # Entry: StrictMode + BrowserRouter
        ├── App.jsx              # Routes, AuthContext, all page components
        ├── lib/api.js           # fetch wrapper + date formatting helper
        └── styles.css           # Design system and responsive layout
```

**Why it is organized this way:** the backend is split by **responsibility layers** (config → middleware → routes), and the routes are split by **audience** (`auth`, organizer-only `events`, anonymous `public`). Splitting by audience makes the security boundary obvious: everything in `events.js` sits behind `router.use(auth)`, and nothing in `public.js` does.

---

## 7. Database Design

### Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ EVENTS : "owns"
    EVENTS ||--o{ REGISTRATIONS : "receives"

    USERS {
        bigint id PK
        varchar organization_name
        varchar name
        varchar email UK
        varchar password_hash
        timestamp created_at
    }
    EVENTS {
        bigint id PK
        bigint user_id FK
        varchar title
        varchar slug UK
        text description
        varchar venue
        datetime starts_at
        datetime ends_at
        int capacity "NULL = unlimited"
        enum status "draft | published | cancelled"
        timestamp created_at
        timestamp updated_at
    }
    REGISTRATIONS {
        bigint id PK
        bigint event_id FK
        varchar name
        varchar email
        varchar phone
        timestamp created_at
    }
```

### Design decisions, column by column

- **`BIGINT UNSIGNED` primary keys.** These never run out, unlike a signed INT's ~2.1 billion. The extra 4 bytes per row are a cheap insurance policy.
- **`users.email UNIQUE`.** The database itself guarantees one account per email. The application check gives a friendly message, but the constraint is the real guarantee.
- **`events.slug UNIQUE`.** The public URL uses a slug instead of the numeric `id`, so:
  - URLs are readable (`/event/product-meetup-lx3k9a`), and
  - IDs can't be enumerated: an outsider can't guess `/event/1`, `/event/2`… to scrape other organizations' events.
  The slug is `slugify(title) + '-' + Date.now().toString(36)`, so two events with the same title still get distinct URLs.
- **`capacity INT UNSIGNED NULL`.** `NULL` means "unlimited". That is clearer than a magic number like `0` or `-1`.
- **`status ENUM('draft','published','cancelled')`.** The database rejects invalid states. `cancelled` is in the schema now so the lifecycle can grow without a migration.
- **`UNIQUE (event_id, email)` on registrations.** This is the core business rule: one person, one seat per event, enforced at the storage layer.
- **`ON DELETE CASCADE`.** Deleting an organization removes its events, and deleting an event removes its registrations. No orphaned rows.
- **`utf8mb4` + `utf8mb4_unicode_ci`.** Full Unicode, including emoji and every script, and case-insensitive comparisons.

### Indexes and the queries they serve

| Index | Query it accelerates |
|---|---|
| `idx_events_user (user_id)` | Dashboard: `WHERE e.user_id = ?` |
| `idx_events_status_slug (status, slug)` + `UNIQUE(slug)` | Public page: `WHERE slug = ? AND status = 'published'` |
| `idx_registrations_event (event_id)` | Attendee list and registration `COUNT(*)` per event |
| `uq_event_email (event_id, email)` | Duplicate-registration lookup, and the safety net against duplicates |

---

## 8. Backend Deep Dive

### 8.1 Request lifecycle

Every request flows through the same pipeline in `server.js`:

```
helmet()            → secure HTTP headers
cors({origin})      → only the configured frontend origin may call the API
express.json(1mb)   → parse body, reject oversized payloads
rateLimit(/api)     → 300 requests / 15 min / IP
router              → auth | events (JWT) | public | health
404 handler         → consistent JSON { message } for unknown routes
error handler       → logs the real error, returns a generic 500 (no stack traces leak)
```

Every route handler is wrapped in `try { … } catch (e) { next(e) }`. That way **one central error handler** decides what the client sees. Internal details are logged server-side and never sent to the client.

### 8.2 Authentication flow

```mermaid
sequenceDiagram
    participant U as Browser
    participant A as API /auth
    participant D as MySQL
    U->>A: POST /register {organizationName, name, email, password}
    A->>A: Validate all fields present, password ≥ 8 chars
    A->>D: SELECT id FROM users WHERE email = ?
    D-->>A: (none)
    A->>A: bcrypt.hash(password, 12)
    A->>D: INSERT INTO users (...)
    A->>A: jwt.sign({id, email}, SECRET, 7d)
    A-->>U: 201 {token, user}
    U->>U: localStorage: token + user → redirect /dashboard
    Note over U,A: Every later call: Authorization: Bearer <token>
```

Details worth calling out:

- **Emails are normalized** (`toLowerCase().trim()`) on both register and login, so `Alex@X.com ` and `alex@x.com` are the same account.
- **Login returns the same message** ("Invalid email or password") whether the email doesn't exist or the password is wrong. This prevents **account enumeration**.
- **The JWT payload is minimal** (`id`, `email`). It carries no roles or personal data, because JWTs are only signed, not encrypted.
- The `requireAuth` middleware verifies the signature and expiry, then attaches `req.user`. Anything invalid or expired gets **401**.

### 8.3 Multi-tenant data isolation

This is the most important security property of the organizer API. **Every** query in `events.js` is scoped by the authenticated user:

```sql
UPDATE events SET ... WHERE id = ? AND user_id = ?
DELETE FROM events      WHERE id = ? AND user_id = ?
SELECT ... FROM registrations r JOIN events e ... WHERE e.id = ? AND e.user_id = ?
```

If Organization A sends `DELETE /api/events/42` and event 42 belongs to Organization B, the query matches zero rows and the API returns **404**, not 403. A 403 would confirm that the event exists. This closes the **IDOR (Insecure Direct Object Reference)** class of bugs, which is one of the most common real-world API vulnerabilities (OWASP API #1, Broken Object Level Authorization).

### 8.4 Dynamic but safe partial updates (`PATCH /events/:id`)

PATCH accepts any subset of fields. To build the SQL safely:

1. Request keys are filtered against an **allow-list** (`title, description, venue, startsAt, endsAt, capacity, status`).
2. Each allowed key maps to a **hard-coded column name**, so the user never controls the SQL text.
3. Values go in as `?` placeholders.

So even though the `SET` clause is built dynamically, nothing user-controlled ever ends up in the SQL string. That gives **mass-assignment protection** (no one can set `user_id`) and **SQL-injection protection** in one step.

### 8.5 The hard part: registering without over-booking

The registration endpoint is the most concurrency-sensitive code in the system. Picture 500 people clicking "Register" the second a popular event is shared, with 100 seats available.

The naive approach is a **check-then-insert race condition**:

```
Request A: COUNT = 99  ✓ room
Request B: COUNT = 99  ✓ room
Request A: INSERT      → 100
Request B: INSERT      → 101  ❌ over capacity
```

My implementation runs the check and the insert inside **one InnoDB transaction with locking reads**:

```mermaid
sequenceDiagram
    participant C as Attendee
    participant API
    participant DB as MySQL (InnoDB)
    C->>API: POST /public/events/:slug/register
    API->>API: validate name + email
    API->>DB: SELECT id, capacity FROM events WHERE slug=? AND status='published'
    API->>DB: BEGIN
    API->>DB: SELECT ... WHERE event_id=? AND email=? FOR UPDATE
    alt already registered
        API->>DB: ROLLBACK
        API-->>C: 409 Already registered
    end
    API->>DB: SELECT COUNT(*) ... WHERE event_id=? FOR UPDATE
    alt count >= capacity
        API->>DB: ROLLBACK
        API-->>C: 409 Event is full
    end
    API->>DB: INSERT INTO registrations ...
    API->>DB: COMMIT
    API-->>C: 201 Registration successful
```

- `FOR UPDATE` on the `event_id` index takes **next-key locks** under InnoDB's default `REPEATABLE READ` isolation. Concurrent registrations for the *same* event are serialized, while registrations for *different* events don't block each other.
- The connection is **always released** in `finally`, so a failure can't leak pooled connections and starve the API.
- Any unexpected error triggers an explicit **ROLLBACK**, so a half-finished registration can't be left behind.
- **Defense in depth:** even if the application check were bypassed, `UNIQUE(event_id, email)` still blocks duplicates at the storage layer.
- Unpublished or draft events return **404** to the public. A draft is invisible, not just "closed".

Section 13 covers how I'd harden this further for flash-sale-level traffic.

### 8.6 Health check

`GET /api/health` runs `SELECT 1` against the pool. It returns **200** when the database is reachable and **503** otherwise. Load balancers, uptime monitors and container orchestrators can use it to take a broken instance out of rotation.

---

## 9. Frontend Deep Dive

### 9.1 Routing and access control

| Path | Page | Access |
|---|---|---|
| `/` | Sign in / Create workspace (one page, toggles mode) | Redirects to `/dashboard` if a token exists |
| `/dashboard` | Stats + searchable event list | Requires a token |
| `/events/new` | Create-event form | Requires a token |
| `/events/:id/registrations` | Attendee table | Requires a token |
| `/event/:slug` | **Public** landing + registration page | Anyone |
| `*` | → `/` | — |

Client-side guards are a **UX convenience only**. The real protection is the API, which rejects unauthenticated calls with 401 no matter what the UI does. A senior engineer never trusts the client for security.

### 9.2 State management

- **Auth state** lives in an `AuthContext` that is initialized from `localStorage`, so a page refresh keeps you signed in. It exposes `login()` and `logout()`.
- **Server state** (events, registrations) is fetched per page with `useEffect` and kept in local component state. After any mutation (publish, delete) the list is re-fetched, so the UI always reflects the database (single source of truth).
- **Derived state** (total registrations, published count, search filtering) is **computed during render**, not stored. Storing derived values invites them to drift out of sync.

### 9.3 The API client (`lib/api.js`)

```js
api('/events', { method: 'POST', body: JSON.stringify(form) })
```

This one wrapper:
- prefixes the base URL from `VITE_API_URL`, so the same build works in every environment,
- attaches `Content-Type` and the `Authorization: Bearer` token,
- tolerates empty or non-JSON bodies,
- turns any non-2xx response into a thrown `Error` carrying the server's human-readable `message`, so every form shows meaningful errors with no per-page error parsing.

### 9.4 UX details that matter

- **Empty states** that guide the next action ("Your first event is waiting → Create your first event").
- **Loading and busy states** on every button ("Please wait…", "Saving…") that also **disable** the button to prevent double submits.
- **Live capacity** on the public page ("37 spots remaining · 63 people registered").
- **One-click copy** of the public link, with a ✓ confirmation.
- **Confirmation before destructive actions** (deleting an event also deletes its registrations).
- **Client-side validation** (required fields, `type=email`, `minLength`, end-time `min` = start-time). This gives instant feedback, and the server re-validates everything anyway.
- **Responsive layout** for phones, since attendees mostly open shared links on mobile.

---

## 10. API Reference

All responses are JSON. Errors always have the shape `{ "message": "human readable" }`.

### Auth

| Method | Route | Body | Success | Errors |
|---|---|---|---|---|
| POST | `/api/auth/register` | `organizationName, name, email, password` | `201 {token, user}` | `400` missing field / short password, `409` email taken |
| POST | `/api/auth/login` | `email, password` | `200 {token, user}` | `401` invalid credentials |

### Organizer (header `Authorization: Bearer <token>` required)

| Method | Route | Body | Success | Errors |
|---|---|---|---|---|
| GET | `/api/events` | — | `200 [event + registration_count]` | `401` |
| POST | `/api/events` | `title, startsAt, endsAt, description?, venue?, capacity?, status?` | `201 event` | `400` missing fields / end ≤ start |
| PATCH | `/api/events/:id` | any subset of the create fields | `200 event` | `400` no valid fields / bad status, `404` |
| DELETE | `/api/events/:id` | — | `200 {message}` | `404` |
| GET | `/api/events/:id/registrations` | — | `200 [registration]` | `401` |

### Public

| Method | Route | Body | Success | Errors |
|---|---|---|---|---|
| GET | `/api/public/events/:slug` | — | `200 event + organization_name + registrationCount` | `404` not found / not published |
| POST | `/api/public/events/:slug/register` | `name, email, phone?` | `201 {message}` | `400`, `404`, `409` duplicate or full |
| GET | `/api/health` | — | `200 {status:'ok'}` | `503` DB down |

**Status-code philosophy:** `400` means you sent bad input, `401` means I don't know who you are, `404` means it doesn't exist *for you*, `409` means your request conflicts with the current state (duplicate or full), and `5xx` means it's our fault.

### Example

```bash
# Register an organization
curl -X POST http://localhost:5000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"organizationName":"Acme","name":"Alex","email":"alex@acme.com","password":"supersecret"}'

# Create a published event
curl -X POST http://localhost:5000/api/events \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"title":"Community Meetup","startsAt":"2026-12-20 18:00:00","endsAt":"2026-12-20 21:00:00","capacity":100,"status":"published"}'
```

---

## 11. Security Model

| Threat | Mitigation in this codebase |
|---|---|
| **SQL injection** | 100% parameterized queries via `mysql2.execute()`. Dynamic `SET` clauses use allow-listed, hard-coded column names. |
| **Password theft from a DB leak** | bcrypt with cost factor 12 and a per-password salt. Plaintext is never stored or logged. |
| **Brute-force login / API abuse** | Global rate limit of 300 requests per 15 minutes per IP on `/api`. |
| **Account enumeration** | Identical error for "no such user" and "wrong password". |
| **Cross-tenant data access (IDOR / BOLA)** | Every organizer query is scoped `AND user_id = ?`. Foreign IDs return 404. |
| **Mass assignment** | Allow-list of updatable fields. `user_id` and `slug` can't be changed through the API. |
| **Event-ID scraping** | Public access is by unguessable slug only. Drafts return 404. |
| **Cross-origin abuse** | CORS restricted to `CLIENT_URL`. |
| **Clickjacking, MIME sniffing, etc.** | `helmet()` security headers. |
| **Information leakage** | Central error handler returns generic 500s. Stack traces stay in server logs. |
| **Large-payload DoS** | JSON body capped at 1 MB. |
| **Secrets in source control** | All secrets come from environment variables. `.env` is git-ignored and only `.env.example` is committed. |
| **XSS** | React escapes all rendered values by default, and the code never uses `dangerouslySetInnerHTML`. |

---

## 12. Key Engineering Decisions and Trade-offs

1. **Raw SQL over an ORM.** The most important logic (locking and transactions in registration) needs exact control of the SQL. The cost is a little more boilerplate. In a larger team I'd add a thin query layer or a query builder such as Knex for consistency.
2. **JWT over server sessions.** Stateless sessions mean horizontal scaling with no shared session store. The cost is that tokens can't be revoked before they expire (7 days). The mitigation is in the roadmap: short-lived access tokens plus refresh tokens.
3. **Slug-based public URLs.** Better for sharing and SEO, and non-enumerable. The cost is a unique index and slug generation on create.
4. **Enforce business rules in the database, not just in code.** Unique and foreign-key constraints and ENUMs mean that even a future buggy endpoint, a manual SQL fix or a second service can't corrupt the data.
5. **No account for attendees.** It maximizes conversion. The cost is no "my registrations" view for attendees. A magic-link email would solve that without passwords.
6. **Separate frontend and API deployments.** The SPA can sit on a CDN and the API can scale independently. The cost is CORS configuration and two deploy targets.
7. **Hard deletes with cascade.** Simple and predictable. In production I'd likely switch to **soft deletes** (`deleted_at`) for audit and recovery, and use the existing `cancelled` status to notify attendees instead of silently deleting their registrations.
8. **Minimal dependencies.** 4 runtime deps on the client and 8 on the server. A smaller supply-chain attack surface, faster installs, and less to audit.

---

## 13. Known Limitations (Honest Assessment)

A good engineer knows where their own system is weak. These are the gaps I'd fix next, roughly in priority order:

| # | Limitation | Impact | Fix |
|---|---|---|---|
| 1 | **No automated tests** | Regressions are caught manually | Jest + Supertest for the API (especially concurrent registration), Vitest + React Testing Library for the UI, run in CI |
| 2 | **Registration concurrency under extreme load** | Gap locks are correct but can **deadlock** under heavy contention, and the API then returns a 500 instead of retrying | Lock the parent row instead (`SELECT … FROM events WHERE id=? FOR UPDATE`) as a single serialization point, or keep a `registered_count` column updated atomically (`UPDATE … SET registered_count = registered_count + 1 WHERE id=? AND registered_count < capacity`), plus retry-on-deadlock |
| 3 | **PATCH validation is thinner than POST** | PATCH doesn't re-check `endsAt > startsAt` or that capacity is positive | Shared schema validation (Zod/Joi) used by both POST and PATCH |
| 4 | **JWT stored in `localStorage`** | Readable by any injected script if an XSS bug is ever introduced | `HttpOnly`, `Secure`, `SameSite` cookies + CSRF token, short-lived access token + refresh rotation |
| 5 | **Route guards read `localStorage` directly rather than auth context** | After clicking "Sign out", the URL may not redirect until the next navigation (the API still correctly rejects calls) | Derive guards from `useAuth().user` via a `<ProtectedRoute>` component |
| 6 | **Timezones** | `DATETIME` stores wall-clock time with no zone, so an event created in IST shows the same clock time to a viewer abroad | Store UTC (`TIMESTAMP` or ISO strings), keep an `event_timezone` column, and render in that zone |
| 7 | **No edit-event screen / no `cancelled` flow in UI** | Organizers must delete and recreate to change details | The edit form reuses the create form, since `PATCH` already supports it |
| 8 | **No email** | No signup confirmation for attendees and no email verification for organizers | Queue-based emails (SES/SendGrid) via a background worker |
| 9 | **No pagination** | Attendee and event lists load fully | Cursor-based pagination (`WHERE id < ? ORDER BY id DESC LIMIT 50`) |
| 10 | **One rate limit for everything** | Login shares the same budget as browsing | A stricter limiter on `/auth/*` and `/register`, plus CAPTCHA on public signup |

---

## 14. How I Would Scale This

Suppose this went from one community to **millions of registrations a day**:

1. **Stateless API → horizontal scaling.** It already uses JWTs and no in-memory state, so it can run N containers behind a load balancer (ECS/EKS/Lambda) with autoscaling on CPU or latency.
2. **Database.**
   - Managed MySQL (Amazon Aurora) with **read replicas** for public event reads and dashboards. Writes (registrations) go to the primary.
   - Replace the `COUNT(*)` subqueries with a **denormalized `registered_count`** updated in the same transaction. That gives O(1) reads.
   - Add an `(event_id, created_at)` index for paginated attendee lists.
3. **Caching.** Public event pages are read far more often than they're written. I'd cache `GET /public/events/:slug` in **Redis/ElastiCache** with a short TTL and invalidate on PATCH, and put the SPA and static assets on a **CDN (CloudFront)**.
4. **Flash-sale registration.** For hot events, put registrations onto a **queue (SQS)** and process them in order, or reserve seats atomically with a **Redis `DECR` counter** and persist asynchronously. The user gets "you're in line" instead of the database melting.
5. **Asynchronous side effects.** Confirmation emails, calendar invites and webhooks go through **SQS + workers**, so the registration request stays fast.
6. **Rate limiting.** Move it to the edge (API Gateway / WAF) and back it with Redis so the limit is shared across all API instances.
7. **Observability.** Structured JSON logs with request IDs, metrics (p50/p99 latency, 4xx/5xx rate, DB pool saturation), tracing (OpenTelemetry → X-Ray), and alarms tied to SLOs.
8. **Delivery.** CI/CD with tests, linting and dependency scanning, versioned DB migrations (Flyway/Knex), and blue-green deploys.

---

## 15. Running Locally

### Prerequisites
- Node.js **18+**
- MySQL **8+**

### 1. Database
```bash
mysql -u root -p < database.sql
```

### 2. Backend
```bash
cd server
cp .env.example .env      # set DB_PASSWORD and a long random JWT_SECRET
npm install
npm run dev               # http://localhost:5000
```
Check it with `curl http://localhost:5000/api/health` → `{"status":"ok","database":"connected"}`

### 3. Frontend
```bash
cd client
npm install
npm run dev               # http://localhost:5173
```
If the API is hosted somewhere else, create `client/.env`:
```env
VITE_API_URL=https://your-api-domain.com/api
```

### Environment variables (`server/.env`)

| Variable | Purpose | Example |
|---|---|---|
| `PORT` | API port | `5000` |
| `CLIENT_URL` | Allowed CORS origin | `http://localhost:5173` |
| `DB_HOST` / `DB_PORT` | MySQL location | `localhost` / `3306` |
| `DB_USER` / `DB_PASSWORD` | MySQL credentials | — |
| `DB_NAME` | Schema name | `event_platform` |
| `JWT_SECRET` | Token signing key (32+ random bytes) | `openssl rand -hex 32` |

### Manual test checklist
1. Create a workspace → you land on the empty dashboard.
2. Create a **draft** event → open its slug URL → you should get **404** (a draft is invisible).
3. Publish it → the public page loads → register.
4. Register the **same email** again → **409 Already registered**.
5. Create an event with capacity **1**, register once, then register with another email → **409 Event is full**.
6. Sign in as a **second organization** → you can't see or modify the first organization's events.

---

## 16. Deployment

### Current setup: Vercel (two projects from one repo) + TiDB Cloud (MySQL-compatible)

| Vercel project | Root directory | How it runs |
|---|---|---|
| API | `server` | `server/api/index.js` exports the Express app as a **serverless function**. `server/vercel.json` rewrites every path to it. Locally, `npm run dev` still starts a normal server (`require.main === module`). |
| Frontend | `client` | Vite static build. `client/vercel.json` rewrites all paths to `index.html` so deep links like `/event/:slug` survive a refresh. |

API environment variables on Vercel: `DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_SSL=true, JWT_SECRET, CLIENT_URL`. Frontend: `VITE_API_URL=https://<api-project>.vercel.app/api`.

*Why serverless works here:* the API is already stateless (JWT, no in-memory sessions), so each function instance is interchangeable. The trade-offs are cold starts and one connection pool per instance, which is fine at this scale. At high scale I'd put a connection proxy (RDS Proxy) in front of the database.

### Other options

| Tier | Suggested host | Notes |
|---|---|---|
| Database | AWS RDS / Aurora MySQL, Railway, Aiven | Import `database.sql`. Enable automated backups. |
| API | Render / Railway / AWS ECS / Elastic Beanstalk | Set every `.env` variable, with `CLIENT_URL` = the frontend origin. Health check path: `/api/health`. |
| Frontend | Vercel / Netlify / S3 + CloudFront | Build with `npm run build` (output in `client/dist`). Set `VITE_API_URL`. Add an SPA fallback rewrite (`/* → /index.html`) so `/event/:slug` deep links work. |

---

## 17. Roadmap

- [ ] Test suite (API integration + UI) and GitHub Actions CI
- [ ] Edit-event page, and a **cancel** flow that notifies attendees
- [ ] Attendee confirmation emails and `.ics` calendar invites
- [ ] CSV export of attendees
- [ ] QR-code tickets and check-in mode at the venue
- [ ] Multiple team members per organization with roles (owner / editor / viewer)
- [ ] Custom registration questions per event
- [ ] Analytics: registrations over time, conversion from page views
- [ ] Paid tickets via Stripe/Razorpay
- [ ] Server-side rendering or prerendering of public pages for SEO and social previews

---

## 18. Interview Counter-Questions and Answers

These are the follow-up questions an interviewer is most likely to ask about this project, with the answer I'd give. Each answer is short enough to say out loud in under a minute.

### A. Product and Scope

**Q1. Why did you build only these features? Where are payments, emails, QR tickets?**
The brief said a well-built working core is valued over many half-done features. So I treated *create → publish → register → see attendees* as the critical path and made it correct: auth, tenant isolation, capacity and duplicate protection. Everything else is in the roadmap with a clear design. I'd rather ship one thing that never over-books than five things that sometimes do.

**Q2. Why can attendees register without an account?**
Conversion. Every extra step in a signup funnel loses people, and an attendee only wants a seat, not a relationship with the platform. Identity is the email, and `UNIQUE(event_id, email)` is enough to stop duplicates. If attendees later need to manage their bookings, I'd add a passwordless magic link rather than passwords.

**Q3. How would you measure whether this product is successful?**
Organizer side: events created per workspace, and what percentage of drafts get published. Attendee side: public page views → registrations (conversion rate), and error rate on the register endpoint. Reliability side: p99 latency and 5xx rate on registration. In Amazon terms, I'd pick one input metric I can control (registration conversion) and one guardrail (zero over-bookings).

### B. Tech Stack Choices

**Q4. Why MySQL and not MongoDB?**
The data is relational (organization → events → registrations), and my two most important rules are relational constraints: one registration per email per event, and never exceed capacity. MySQL gives me unique keys, foreign keys with cascades, and ACID transactions with row locks for those for free. In MongoDB I'd be re-implementing integrity in application code, which is exactly where bugs hide.

**Q5. Why not PostgreSQL?**
Honestly, Postgres would be equally good, and I'd be happy to use it. Both give me transactions, constraints and row locking. I chose MySQL for wide managed-hosting availability. Nothing in the design is MySQL-specific apart from `ENUM` and `ON UPDATE CURRENT_TIMESTAMP`, which are easy to port.

**Q6. Why no ORM like Prisma or Sequelize?**
The most critical code is a transaction with locking reads (`SELECT … FOR UPDATE`). I wanted to see and control the exact SQL and be able to explain every lock it takes. ORMs make simple CRUD faster but hide the details exactly where correctness matters. With a bigger team I'd add a query builder or ORM for the routine CRUD and keep raw SQL for the hot path.

**Q7. Why Express and not NestJS or Spring Boot?**
For a small API, Express is minimal, well understood, and has mature security middleware (helmet, cors, rate-limit). NestJS or Spring add structure that pays off with many developers and modules. I'd switch if the codebase grew to several teams. The layering I used (config / middleware / routes) is already the skeleton those frameworks enforce.

**Q8. Why Vite and not Create React App or Next.js?**
CRA is deprecated and slow. Vite gives instant dev startup and an optimized production build with almost no config. Next.js is the better choice if public event pages need SEO and rich link previews, because it would server-render them. That's on my roadmap. For the MVP, a static SPA on a CDN is simpler and cheaper.

**Q9. Why didn't you use Redux?**
There is exactly one piece of global client state: the logged-in user. React Context handles that in about 5 lines. Everything else is server state, and the right tool for that is a server-cache library like React Query, not Redux. Adding Redux here would be complexity without a problem to solve.

### C. Database and Concurrency (the deepest probes)

**Q10. Two people click "Register" for the last seat at the same time. What happens?**
Both requests enter a transaction. The first runs `SELECT COUNT(*) … WHERE event_id=? FOR UPDATE`, which takes next-key locks on that event's index range. The second request blocks on the same locking read until the first commits. When it continues, it sees the new count, finds the event full, rolls back and returns 409 "Event is full". The check and the insert happen atomically, so the event can't be over-booked.

**Q11. Can that locking approach fail?**
Yes, under heavy contention InnoDB gap locks can deadlock. MySQL detects the deadlock and kills one transaction, and today that surfaces as a 500 error. It never corrupts data, but it's a bad user experience. I have two fixes:
1. Lock the single parent row (`SELECT … FROM events WHERE id=? FOR UPDATE`), which gives one clear serialization point and no gap-lock deadlocks.
2. Better: keep a `registered_count` column and do a conditional atomic update, `UPDATE events SET registered_count = registered_count + 1 WHERE id = ? AND registered_count < capacity`. If it affects 0 rows, the event is full. That is one statement, with no explicit lock and O(1) reads.

Either way I'd add a retry on deadlock error code 1213.

**Q12. Why did you also add a UNIQUE constraint if the code already checks for duplicates?**
Defense in depth. The code gives a friendly 409. The constraint is the guarantee: it still holds if a future endpoint forgets the check, if someone runs a manual SQL fix, or if a race slips through. Invariants that matter belong in the database.

**Q13. Which isolation level are you using, and why does it matter?**
InnoDB's default, `REPEATABLE READ`. It matters because locking reads (`FOR UPDATE`) at that level take next-key locks, which also lock the gaps, so a concurrent insert into the same event's range is blocked. Under `READ COMMITTED`, gap locking is mostly disabled, and the count-based check would no longer be safe. That's another reason I'd move to the atomic counter, which is safe at any isolation level.

**Q14. Why use a slug in the public URL instead of the event ID?**
Two reasons. It's readable and shareable (`/event/community-meetup-lx3k9a`). And it's not enumerable: with numeric IDs anyone could walk `/event/1, /2, /3…` and scrape every organization's events. The base-36 timestamp suffix also keeps slugs unique when two events have the same title.

**Q15. What indexes did you add and how did you decide?**
I started from the queries, not the tables. Dashboard filters by `user_id`, so `idx_events_user`. The public page looks up by `slug` and `status`, so a unique index on slug plus `(status, slug)`. Attendee lists and counts filter by `event_id`, so `idx_registrations_event`. The duplicate check is covered by the unique `(event_id, email)` index. Every hot query is an index lookup, not a table scan.

**Q16. Your dashboard runs a COUNT subquery per event. Isn't that slow?**
At MVP scale it's fine, because it's an indexed count per event. At scale it's O(registrations) per page load, so I'd denormalize a `registered_count` column maintained in the same transaction as the insert (the same column from Q11). Dashboard reads become O(1). It's a classic read-heavy trade-off: slightly more write work for much cheaper reads.

### D. Security

**Q17. How do you stop Organization A from deleting Organization B's events?**
Every organizer query includes `AND user_id = ?`, using the ID from the verified JWT, never from the request body. If A sends B's event ID, the query matches zero rows and I return 404. That's deliberate: a 403 would confirm the event exists. This prevents Broken Object Level Authorization (IDOR), which is OWASP's #1 API risk.

**Q18. Your PATCH builds SQL dynamically. Isn't that SQL injection?**
No. The field names are filtered through an allow-list, and each one maps to a hard-coded column name, so the user never controls any SQL text. All values go through `?` placeholders as prepared statements. The same allow-list also blocks mass assignment: nobody can PATCH `user_id` to steal an event.

**Q19. JWT in localStorage is considered insecure. Why did you do it?**
It's a known trade-off, and I've listed it as a limitation. localStorage is readable by JavaScript, so if an XSS bug ever appeared, the token could be stolen. My current mitigations are that React escapes all output and I never use `dangerouslySetInnerHTML`. The production fix is an `HttpOnly; Secure; SameSite` cookie, a short-lived access token with a refresh token, and CSRF protection.

**Q20. How do you log a user out or revoke a token?**
Today, logout deletes the token on the client, and the token itself stays valid until its 7-day expiry. That's the cost of stateless JWTs. To fix it, I'd use 15-minute access tokens plus rotating refresh tokens stored server-side, so revocation means deleting the refresh token. For "log out everywhere", I'd add a `token_version` on the user and check it in the payload.

**Q21. Why bcrypt with cost 12?**
bcrypt is deliberately slow and salted, so a leaked database can't be cracked quickly with GPUs or rainbow tables. Cost 12 is about 250 ms per hash. Users barely notice it at login, but an attacker's guess rate drops by orders of magnitude. The cost factor can be raised over time as hardware gets faster.

**Q22. Why does login say "invalid email or password" instead of "email not found"?**
To prevent account enumeration. If the messages differed, an attacker could find out which emails have accounts and then target them for phishing or credential stuffing.

### E. Scaling and Operations (the "Amazon scale" questions)

**Q23. A celebrity shares an event link and 1 million people hit it in 5 minutes. What breaks first?**
First the database: every page view runs a lookup plus a count, and every registration takes locks on the same event. My plan:
1. Put **reads** behind a CDN and a Redis cache with a short TTL, invalidated on update. Most of the traffic is page views, not registrations.
2. Turn **writes** into the atomic counter, or for extreme cases a Redis `DECR` seat counter that admits only `capacity` requests and pushes them to an SQS queue for persistence.
3. Scale API containers horizontally. That's possible because the API is stateless.
4. Add edge rate limiting and a CAPTCHA to keep out bots.

**Q24. How would you deploy this on AWS?**
CloudFront + S3 for the SPA. ECS Fargate or Lambda behind an ALB or API Gateway for the API, with autoscaling and `/api/health` as the target-group health check. Aurora MySQL with read replicas. ElastiCache Redis for cache and rate limiting. SQS + Lambda workers for emails. Secrets Manager for `JWT_SECRET` and database credentials. CloudWatch + X-Ray for logs, metrics, tracing and alarms. WAF in front for bot protection.

**Q25. How do you know the system is healthy in production?**
Health checks for liveness, golden-signal metrics (latency, traffic, errors, saturation, especially DB connection-pool usage), structured logs with a request ID, and alarms on SLOs such as "99.9% of registrations succeed in under 500 ms". The connection pool is capped at 10 per instance, so I'd watch the total across instances against the database's `max_connections`.

**Q26. How would you roll out a database schema change without downtime?**
Expand and contract: add the new column as nullable, deploy code that writes both old and new, backfill, switch reads, then remove the old column in a later release. Each step is backwards compatible and versioned with a migration tool (Flyway/Knex), so rollbacks are safe.

### F. Code Quality and Self-Critique

**Q27. There are no tests. Why, and what would you test first?**
Time-boxed delivery: I spent the time on correctness of the core flows and tested them manually with a written checklist (Section 15). The first automated test I'd write is a **concurrency test**: fire 50 parallel registrations at an event with capacity 10 and assert exactly 10 succeed and 40 get 409. That one test protects the most important invariant. Next would be tenant isolation (Org B can't read or modify Org A's events), then auth edge cases. Jest + Supertest against a real MySQL in Docker, running in CI.

**Q28. If you had one more week, what would you change?**
1. Tests + CI.
2. Zod validation shared across POST and PATCH (PATCH currently doesn't re-check `endsAt > startsAt`).
3. HttpOnly-cookie auth with refresh tokens.
4. The atomic `registered_count` counter.
5. An edit-event page and a cancel flow that notifies attendees.
6. UTC storage plus an event timezone.
7. Split `App.jsx` into per-page files with a `<ProtectedRoute>` component.

**Q29. Which part of your own code are you least happy with?**
`App.jsx`, where all the page components sit in one dense file. It works, but it's harder to review and test. Also, the route guards read `localStorage` directly instead of auth context, so the logout redirect isn't instant. I'd split pages into `pages/`, extract shared components, and drive guards from `useAuth()`. Being upfront about this matters more to me than pretending the MVP is perfect.

**Q30. What was the hardest bug or decision?**
The registration race condition. The obvious "count, then insert" code passes every manual test and still over-books under real concurrency. Recognizing that it's a check-then-act race, and solving it with a transaction and locking reads plus a database constraint as backup, was the most important design decision in the project. It's also why I chose a relational database.

### G. Behavioral Hooks (Amazon Leadership Principles)

| Principle | Where it shows up in this project |
|---|---|
| **Customer Obsession** | No attendee accounts (frictionless signup), clear error messages, live "spots remaining", mobile-first public page |
| **Dive Deep** | Chose raw SQL so I could reason precisely about locks and isolation levels in registration |
| **Insist on the Highest Standards** | Business rules enforced in the database, not only in code; tenant isolation on every query |
| **Bias for Action** | Shipped a working, end-to-end core within the deadline instead of a broad half-done feature list |
| **Frugality** | Minimal dependencies, static frontend on a CDN, no infrastructure the MVP doesn't need |
| **Earn Trust** | Section 13 openly lists the system's weaknesses and the fix for each |
| **Think Big** | Section 14 maps a clear path from MVP to million-user, flash-sale-scale architecture |

---

### Summary

> I built a three-tier event platform with React on the front, a stateless Express API in the middle, and MySQL underneath. I chose a relational database because the domain is relational and the critical business rules (one registration per person, never exceed capacity) need **constraints and transactions**, not just application code. The two things I'm proudest of are **tenant isolation**, where every organizer query is scoped to its owner so cross-organization access is impossible by construction, and **race-free registration**, where the capacity check and the insert happen atomically inside one locked transaction. I also know exactly where it's weak (no tests yet, JWT in localStorage, deadlock retries under extreme load) and what I'd do about each, from short-term fixes to an AWS architecture that handles flash-sale traffic.
