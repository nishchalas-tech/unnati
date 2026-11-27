# UNNATI — Collective Production. Transparent Earnings.

Agentic production and payment orchestration for women's Self-Help Groups.
Tech4Bharat 2026 · Problem Statement 8.1 (SHG order fulfilment and pay).

One bulk order, carried from the buyer's first call to the last rupee: quote first,
allocate with reasons, monitor production, recover from disruption, inspect by stage,
pay by accepted quantity, and prove the group's reliability.

---

## Run it on your own machine (5 minutes)

You need **Python 3.10+** and **Node.js 18+**. Nothing else — the database is SQLite and
the demo data seeds itself on first start.

### 1. Backend dependencies

```bash
cd unnati/backend
python -m venv .venv

# macOS / Linux
source .venv/bin/activate
pip install -r requirements.txt

# Windows (PowerShell)
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. Build the frontend once

```bash
cd ../frontend
npm install
npm run build
```

### 3. Start the app on one port

```bash
cd ../backend
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open **http://localhost:8000** — full screen, no iframe. FastAPI serves the built
React app *and* the API on the same port, so there is no CORS or proxy to think about.

On Windows the same command works; if `uvicorn` is not on your PATH use
`python -m uvicorn app.main:app --port 8000`.

### Sign in

| Who | Phone | PIN | Sees |
|---|---|---|---|
| Kavya Gowda — President (leader) | `9000000001` | `1234` | Full workspace, approvals, payouts |
| Rukmini B — leader | `9000000004` | `1234` | Same workspace, second approver |
| Bhagya — member | `9000000008` | `1111` | Phone workspace (`/me`) only, own earnings |
| Any member `…002`–`…015` | `9000000002`–`9000000015` | `1111` | Own work and passbook |

### Controls on the first screen

* `/` — public landing page (the pitch).
* `/login` — sign in with phone + PIN.
* `/app` — the group workspace (leaders only; members are redirected to `/me`).
* `/app/orders/4` — **the order workspace**, seven tabs: Quote & costing → Allocation →
  Production → Quality → Earnings → Payout → Delivery & audit. This is the heart of the demo.
* `/me` — the member phone app: progress updates (works offline), audible passbook,
  questions to the leader.
* `/app/capabilities` — what is Working / Simulated / Planned, stated plainly.

### Check the data is really there

```bash
curl http://localhost:8000/api/health
```

```json
{"ok": true, "database": "ok", "group": "Ganga Mahila Okkuta",
 "counts": {"members": 15, "orders": 5, "tasks": 15,
            "inspections": 28, "earnings": 26, "audit_entries": 73},
 "seeded": true}
```

If `seeded` is `false`, run the reset below. No login is needed for this probe.

### Reset the demo data

```bash
cd backend
python reset_demo.py     # drops, recreates and reseeds the SQLite database
```

---

Resetting copies the current file to `backend/data/backups/unnati-<timestamp>.db`
first (the last 10 are kept), so a reset never destroys a state you wanted to
look at again.

## Responsive behaviour

The interface is one layout from 320 px to ultrawide — nothing is a separate
"mobile version":

| Width | What changes |
|---|---|
| ≤ 1100 | Tighter gutters, smaller display type |
| ≤ 980 | Sidebar becomes a drawer (hamburger), breadcrumbs truncate, notification popover fits the screen |
| ≤ 900 | Landing nav collapses to the wordmark + one call to action |
| ≤ 760 | Stat cards 2-up, tables scroll with the name column pinned, dialogs become bottom sheets, banners drop their button to its own row |
| ≤ 560 | Six low-priority register columns hide (the due date moves under the order name), connection pill becomes a dot, "New order" becomes an icon, inputs go to 15 px so iOS does not zoom |
| ≤ 420 | Stats single column; the member app lifts "Update progress" above the quantity chips |

Dialogs are rendered through a React portal, so nothing can trap them off-screen,
and they size themselves to the *visible* viewport (`100dvh`) rather than the
layout viewport.

The four registers — orders, members, payouts and the audit trail — stop being
tables below 560 px and become card lists, because a sideways-scrolling table on
a phone hides the one column that matters (status, availability, amount, actor).
The member app is framed as a rounded device card on screens wider than 640 px,
with its tab bar pinned inside the frame.

Check it yourself: every route is verified overflow-free from 320 px to 1440 px
(`document.documentElement.scrollWidth <= window.innerWidth`, and
`window.innerWidth` must equal the requested width — a header that overflows by
even 8 px makes mobile Chrome widen the layout viewport, zoom the page out and
push fixed bars off-screen).

## Two-terminal development mode (hot reload)

```bash
# terminal 1
cd backend && source .venv/bin/activate
uvicorn app.main:app --reload --reload-dir app --port 8000

# terminal 2
cd frontend && npm run dev
```

Open **http://localhost:5173**. Vite proxies `/api` to port 8000 (see `vite.config.ts`).

> If a page looks stale after editing, stop Vite and run `npm run dev -- --force`
> once. Vite caches module resolution, and this project has no framework smarts to hide that.

---

## Deploy

### Docker (single container, single port)

```bash
docker build -t unnati .
docker run -p 8000:8000 -e UNNATI_SECRET=change-me unnati
# open http://localhost:8000
```

### Any VM / PaaS

```bash
cd frontend && npm ci && npm run build
cd ../backend && pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Useful environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `sqlite:///backend/data/unnati.db` | Point at PostgreSQL in production (`postgresql://…` is rewritten to the psycopg driver) |
| `UNNATI_SECRET` | dev fallback | JWT signing key — **set this in any real deployment** |
| `UNNATI_TOKEN_TTL_HOURS` | `24` | Session length in hours |
| `UNNATI_PIN_SALT` | dev fallback | Pepper for PIN hashing — change it before first use in production (it cannot be changed later without resetting PINs) |

A `docker-compose.yml` with Postgres is included for a two-service deployment.

---

## What is implemented, and what is honest about itself

Every capability in the interface carries a label — **Working**, **Simulated** or **Planned** —
and the same label is served by `GET /api/capabilities`. The short version:

* **Working** — quote-first costing with a loss warning, explainable and challengeable
  allocation with a fairness audit, deadline risk with agentic recovery options under human
  approval, four-stage quality with rework traceability, deterministic earnings with an
  audible Kannada/English passbook, offline progress sync with conflict detection,
  consent-based reliability sharing, append-only audit trail.
* **Simulated** — payment settlement (a sandbox rail, clearly labelled; the two-approver
  gate itself is real) and LLM requirement extraction (rule-based in this build; the same
  node accepts a Groq-compatible call behind an environment variable).
* **Planned** — OpenCV defect pre-screening, WhatsApp/SMS delivery of the passbook,
  federation-level dashboards.

Money is never model-generated. `Ei = Σj (Aij × Rj) + Bi + Ji` is computed from accepted
quantity and the approved rate card, and every adjustment needs a written reason.

---

## Layout

```
unnati/
├── backend/
│   ├── app/
│   │   ├── main.py          FastAPI app, serves the built PWA + /api
│   │   ├── models.py        SQLAlchemy models (orders, allocation, quality, money, audit)
│   │   ├── serializers.py   the workspace() bundle the order screen consumes
│   │   ├── seed.py          demo group, 15 members, 4 historical orders
│   │   ├── services/        costing, allocation, risk, recovery, earnings, reliability
│   │   └── routers/         auth, people, orders, allocation, production, quality, money, ops
│   ├── reset_demo.py        drop → create → reseed
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── pages/           Landing, Login, Dashboard, Orders, NewOrder, OrderWorkspace,
│   │   │                    Members, Payouts, Reliability, AuditLog, Settings,
│   │   │                    Capabilities, MemberApp, PublicReport
│   │   ├── components/
│   │   │   ├── workspace/   Quote, Allocation, Production, Quality, Earnings, Payout, Record
│   │   │   ├── Layout.tsx   sidebar shell, roles, notifications
│   │   │   ├── Passbook.tsx audible earnings card
│   │   │   └── ui.tsx       hand-built design system (no UI framework)
│   │   ├── lib/             api, auth, i18n (KN/EN), speech, offline queue, hooks, format
│   │   └── styles/          base.css (tokens) + app.css (shell, member app, print)
│   ├── public/fonts/        self-hosted Noto Sans Kannada
│   └── vite.config.ts
├── Dockerfile
├── docker-compose.yml
└── docs/                    capability matrix, demo script, credentials
```

No UI framework, no icon library, no CDN, no web font service. The design system in
`src/styles/base.css` and `src/components/ui.tsx` is written for this project only, and the
Kannada typeface is served from `frontend/public/fonts` so the app renders Kannada even on
devices that ship no Indic font.

## Notes for a real deployment

The session token is accepted from `Authorization: Bearer`, an `X-Unnati-Token`
header, an `unnati_token` cookie, or a `?t=` query parameter. The browser sends
the first two and retries with the fourth, which keeps sign-in working behind
proxies that rewrite or drop headers (this bit us in a preview host).

SQLite runs in WAL mode with foreign keys on and a 15 s busy timeout, so a phone
posting progress and the leader's dashboard polling do not block each other.


* Set `UNNATI_SECRET`, run behind HTTPS, and keep `/api/docs` closed or behind auth.
* PINs are stored as salted PBKDF2 hashes; sessions are JWTs. There is no password-reset
  email flow — a facilitator resets a PIN, by design.
* Payouts do not move real money. Wire `services/earnings.py` to a licensed rail
  (UPI/NEFT via a bank or PSP) only after the group's two-approver policy is agreed in writing.
* The reliability profile is evidence of past delivery. It is **not** a credit score and
  the system does not approve any loan.
