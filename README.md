# Gather — Event Management & Registration Platform

A full-stack event platform built for the Addon Shareware technical assignment. Organizations can create an account, create and publish events, share public registration pages, and manage attendee registrations from a dashboard.

## Features

- Organization workspace registration and login (bcrypt password hashing + JWT sessions)
- Create events with title, description, venue, dates, capacity and draft/published status
- Publish/unpublish events and share a public event URL
- Public event landing page with attendee registration
- Duplicate-registration prevention and capacity checks
- Organizer dashboard with event and registration totals
- Attendee list for each event
- Organization-level data isolation in authenticated event endpoints
- API rate limiting, Helmet security headers, parameterized SQL queries

## Tech stack

- Frontend: React 18, Vite, React Router, Lucide icons, custom responsive CSS
- Backend: Node.js, Express
- Database: MySQL 8+
- Authentication: JWT + bcryptjs

## Requirements

- Node.js 18+
- MySQL 8+

## Run locally

### 1. Database

Create the schema and tables:

```bash
mysql -u root -p < database.sql
```

### 2. Backend

```bash
cd server
cp .env.example .env
```

Update `.env` with your MySQL credentials and a long random `JWT_SECRET`.

```bash
npm install
npm run dev
```

API starts at `http://localhost:5000`. Check `http://localhost:5000/api/health`.

### 3. Frontend

Open a second terminal:

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`.

If the API is hosted at another URL, create `client/.env` with:

```env
VITE_API_URL=https://your-api-domain.com/api
```

## Main API routes

| Method | Route | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Create organization account |
| POST | `/api/auth/login` | Public | Sign in |
| GET | `/api/events` | JWT | List current organization's events |
| POST | `/api/events` | JWT | Create event |
| PATCH | `/api/events/:id` | JWT | Update event / publish / unpublish |
| DELETE | `/api/events/:id` | JWT | Delete event |
| GET | `/api/events/:id/registrations` | JWT | List event attendees |
| GET | `/api/public/events/:slug` | Public | View published event |
| POST | `/api/public/events/:slug/register` | Public | Register attendee |
| GET | `/api/health` | Public | API and DB health check |

Authenticated routes require `Authorization: Bearer <token>`.

## Database model

- `users`: one account per organization workspace
- `events`: belongs to a user/organization; has a unique public slug
- `registrations`: belongs to an event; unique `(event_id, email)` prevents duplicate signups

Deleting an organization cascades to its events; deleting an event cascades to its registrations.

## Suggested deployment

1. Create a managed MySQL database and import `database.sql`.
2. Deploy `server` as a Node web service. Configure all variables from `.env.example`; set `CLIENT_URL` to the deployed frontend origin.
3. Deploy `client` as a static Vite site. Set `VITE_API_URL` to the deployed API URL ending in `/api`.
4. Test account registration, login, event creation, publishing, public signup, capacity limit and attendee list on the deployed URLs.

## Important production hardening before launch

- Use HTTPS and a strong unique JWT secret; never commit `.env` files.
- Configure CORS to the exact production frontend origin.
- Add email verification and attendee confirmation emails if required by the full brief.
- Add automated tests, structured logging, backups and monitoring.
- For high-concurrency ticketing, enforce capacity with a dedicated event-row lock/transaction strategy and consider payment-provider integration only if the assignment asks for it.

## Scope note

This implementation is based on the requirements visible in the hiring email screenshots. The email mentions a separate PDF brief, which was not included in the uploaded images. Compare this MVP against that PDF before final submission in case it specifies extra requirements.
