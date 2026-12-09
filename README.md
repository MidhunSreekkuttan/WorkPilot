<div align="center">

# WorkPilot

**Real-time collaborative workspace, sprint & task management, and team messaging platform.**

Built with **React 19 + Vite**, **Django 6 + DRF**, **Node.js + Socket.IO**, and **PostgreSQL**.

![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)
![Django](https://img.shields.io/badge/Django-6.1-092E20?style=flat-square&logo=django&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Socket.IO_4-339933?style=flat-square&logo=node.js&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-orange?style=flat-square)

</div>

---

## What is WorkPilot?

**WorkPilot** brings multi-tenant project management, Kanban task tracking, live presence, direct messaging, and team notifications together in one unified workspace hub.

Unlike basic CRUD task trackers, WorkPilot runs a **decoupled three-service architecture** where Django owns relational business logic and permissions, while a dedicated Node.js + Socket.IO gateway handles low-latency presence, typing indicators, project chat rooms, and instant state synchronization across connected clients.

### Core Capabilities

* **Multi-Tenant Workspaces & Role Governance**
  * Create isolated team workspaces, generate time-limited invitation tokens, and accept, decline, or revoke pending invites.
  * Distinct **Manager** and **Member** views: managers control team membership, workspace settings, project creation, and task assignments; members get focused task queues and execution views.
  * Built-in workspace activity audit trail and analytics overview.
* **Projects, Kanban Boards & File Collaboration**
  * Switch seamlessly between Kanban boards and filterable table views with priority badges, status workflows, deadlines, and assignee tracking.
  * Rich task inspector supporting `@mention` notifications, comments, and authorized binary file attachments (up to `30 MB`).
  * Dedicated workspace and project file libraries with authorized in-browser image/text/PDF previews and secure downloads.
* **Real-Time Presence, Messaging & Friends Network**
  * **1-on-1 Direct Chats** and **Project Discussion Threads** with instant message broadcasting, read receipts, typing indicators, and attachment previews.
  * **Live Online Presence** across workspaces and chat lists with multi-tab tracking and reconnect state resynchronization.
  * **Friends & Teammate Discovery** to connect across shared workspaces or invite people by email/username handle.
* **Resilient Authentication & Caching**
  * Supports Email/Password registration + login as well as **Google OAuth 2.0** sign-in.
  * Uses `HttpOnly` JWT cookies with automatic **rotating refresh tokens** and an **`Authorization: Bearer`** fallback for cross-origin production deployments.
  * Client queries use **TanStack Query v5** backed by user-scoped **IndexedDB (`localforage`)** persistence, cleared cleanly on logout or account switch.
* **Notifications & Environment-Aware Emails**
  * Real-time in-app notification bell with customizable user delivery preferences (`NotificationPreference`) and a scheduled management command (`send_task_deadline_notifications`) for upcoming/overdue task reminders.
  * Automatically uses **SMTP** in development and **EmailJS over HTTPS** in production (`DJANGO_ENV=production`) to stay compatible with platforms that restrict outbound SMTP ports.

---

## Architecture Overview

```mermaid
flowchart LR
    Client["React + Vite SPA (client :5173)"]
    Django["Django REST API + SimpleJWT (backend :8000)"]
    Node["Node.js + Socket.IO Gateway (node :3000)"]
    DB[("PostgreSQL 17 / Neon")]

    Client -- "REST API (/api/*) - Cookies / Bearer JWT" --> Django
    Client -- "WebSockets (/socket.io) - JWT Auth" --> Node
    Django -- "SQL / ORM" --> DB
    Django -- "POST /internal/events/emit (HMAC)" --> Node
    Node -- "Persist & Verify (Bearer JWT + HMAC)" --> Django
```

### How the Services Work Together
1. **Browser -> Django (`:8000`)**: Handles authentication, workspaces, projects, tasks, file storage, friend requests, and initial data loads.
2. **Browser -> Node.js (`:3000`)**: Fetches a short-lived signed token from Django (`GET /api/auth/socket-token/`), opens a Socket.IO connection, tracks live presence, and streams messages/typing events.
3. **Django <-> Node.js Internal Bridge**: When Django commits mutations (e.g., workspace invites, task assignments, friend requests), it pushes events to Node's `/internal/events/emit` signed with `REALTIME_INTERNAL_SECRET`; when Node receives chat messages over WebSockets, it persists them through Django's REST API signed with an HMAC `X-WorkPilot-Internal-Auth` header.

---

## Project Structure

```text
WorkPilot/
├── client/                         # React 19 + Vite + Tailwind CSS v4 frontend
│   ├── public/                     # Static assets (logo, icons)
│   ├── src/
│   │   ├── components/             # Shared UI (Navbar, SideBar, Chats, Friends, Settings)
│   │   ├── configs/                # AxiosInstance, IndexDB, realtimeCache, API helpers
│   │   ├── context/                # GlobalUserContext, SocketContext, ThemeContext, QueryCacheBridge
│   │   ├── layouts/                # Global and workspace navigation shells
│   │   ├── pages/                  # Landing, Login/Signup, Dashboard, Chats, Friends, Settings
│   │   ├── routes/                 # GlobalRoutes & WorkSpaceRoutes
│   │   └── workspace/              # Role-separated managers/, members/, and shared/ views
│   ├── vercel.json                 # SPA rewrite configuration for Vercel deployment
│   └── package.json
├── backend/                        # Django 6.1 + DRF REST backend
│   ├── accounts/                   # Custom UUID User model, Cookie/Bearer JWT auth, Google OAuth, avatars
│   ├── activity/                   # Workspace activity logs
│   ├── backend/                    # Settings, root URLs, and environment-aware Email/EmailJS module
│   ├── chats/                      # Direct messaging models, services, and internal HMAC verification
│   ├── friends/                    # Friend discovery, requests, and friendships
│   ├── notifications/              # Notification feeds, preferences, realtime emitter, deadline command
│   ├── projects/                   # Projects, memberships, discussions, and project files
│   ├── tasks/                      # Tasks, status transitions, comments, and attachments
│   ├── workspaces/                 # Multi-tenant workspaces, invitations, files, and overview analytics
│   ├── requirements.txt
│   └── manage.py
├── node/                           # Express 5 + Socket.IO 4 real-time gateway
│   ├── src/
│   │   ├── middleware/             # JWT handshake authentication
│   │   ├── services/               # Django REST client for message persistence
│   │   ├── socket/                 # Presence, direct chat, project chat, and notification handlers
│   │   ├── config.js               # Environment & shared secret loader
│   │   └── server.js
│   ├── tests/socket.test.mjs       # Node.js test suite
│   └── package.json
└── docker-compose.yml              # Full local stack (PostgreSQL + Django + Node + Vite)
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 6, Tailwind CSS v4, React Router v7, TanStack Query v5, Axios, Socket.IO Client 4, `@react-oauth/google`, `localforage`, Oxlint |
| **Core Backend** | Python 3.13, Django 6.1, Django REST Framework, SimpleJWT, `django-cors-headers`, Psycopg 3, `google-auth`, Gunicorn |
| **Real-Time Service** | Node.js (ESM), Express 5, Socket.IO 4, `jsonwebtoken`, `cors` |
| **Database & Infra** | PostgreSQL 17 (Docker Compose) or Neon PostgreSQL, Docker & Docker Compose, Vercel + Render |

---

## How to Run WorkPilot Locally

### Prerequisites

* **Option 1 (Docker):** [Docker Desktop](https://www.docker.com/products/docker-desktop/) (includes Docker Compose).
* **Option 2 (Manual):** Python `3.11+` (recommended `3.13`), Node.js `18+`, npm, and a PostgreSQL instance (local PostgreSQL or a free [Neon](https://neon.tech/) database).

---

### Option 1: Run with Docker Compose (Fastest)

Docker Compose boots PostgreSQL 17, runs database migrations automatically, and starts Django (`:8000`), Node.js (`:3000`), and Vite (`:5173`) together with pre-configured local defaults.

1. **Clone the repository:**
   ```bash
   git clone https://github.com/midhunsreekkuttan/workpilot.git
   cd workpilot
   ```

2. **(Optional) Configure Google OAuth & Email in `client/.env` and `backend/.env`:**
   Basic email/password signup, workspaces, tasks, and live chats work out of the box with Docker defaults. To enable Google Sign-In or local SMTP email sending, create minimal `.env` files (see [Environment Variables](#environment-variables) below).

3. **Build and start all containers:**
   ```bash
   docker compose up --build
   ```

4. **Open the application:**
   * **Frontend App:** [http://localhost:5173](http://localhost:5173)
   * **Django API / Admin:** [http://127.0.0.1:8000/admin/](http://127.0.0.1:8000/admin/)
   * **Realtime Health Check:** [http://127.0.0.1:3000/health](http://127.0.0.1:3000/health)

   To stop the stack cleanly:
   ```bash
   docker compose down
   ```

---

### Option 2: Manual Local Setup (Without Docker)

You will run **three services** in separate terminal windows: Django (`backend/`), Node.js (`node/`), and Vite (`client/`).

#### 1. Clone the repository
```bash
git clone https://github.com/midhunsreekkuttan/workpilot.git
cd workpilot
```

#### 2. Set up the Django Backend (`backend/`)

**Windows (PowerShell):**
```powershell
cd backend
python -m venv ..\env
..\env\Scripts\Activate.ps1
pip install -r requirements.txt
```

**macOS / Linux (Bash/Zsh):**
```bash
cd backend
python3 -m venv ../env
source ../env/bin/activate
pip install -r requirements.txt
```

Create `backend/.env` (see template below), then apply migrations and start Django:
```bash
python manage.py migrate
python manage.py runserver 8000
```

#### 3. Set up the Node.js Real-Time Service (`node/`)

Open a **second terminal**:
```bash
cd node
npm install
npm run dev
```
> **Note:** `node/src/config.js` reads `node/.env` first and automatically falls back to `backend/.env` for shared values such as `DJANGO_SECRET_KEY` and `NODE_INTERNAL_SECRET`. Keep `DJANGO_SECRET_KEY` (or `JWT_SECRET`) and `REALTIME_INTERNAL_SECRET` / `NODE_INTERNAL_SECRET` identical between Django and Node.js.

#### 4. Set up the React Frontend (`client/`)

Open a **third terminal**:
```bash
cd client
npm install
npm run dev
```

Vite serves the app at **[http://localhost:5173](http://localhost:5173)** and automatically proxies `/api` requests to `http://127.0.0.1:8000` and `/socket.io` WebSocket traffic to `http://127.0.0.1:3000`.

---

## Environment Variables

Create the following `.env` files for manual local setup (Docker Compose already injects local database and secret defaults, so only add what you need):

### `backend/.env`
```env
DJANGO_ENV=development
DJANGO_DEBUG=True
DJANGO_SECRET_KEY=replace-with-a-long-random-secret-key
ALLOWED_HOSTS=localhost,127.0.0.1
FRONTEND_URL=http://localhost:5173

# Database (LOCAL_DB is used when DJANGO_ENV=development; DATABASE_URL in production)
LOCAL_DB=postgresql://postgres:postgres@127.0.0.1:5432/workpilot
DATABASE_URL=
DB_SSLMODE=disable

# Realtime Node.js bridge
REALTIME_ENABLED=true
REALTIME_SERVER_URL=http://127.0.0.1:3000
REALTIME_INTERNAL_SECRET=replace-with-shared-internal-secret
NODE_INTERNAL_SECRET=replace-with-shared-internal-secret

# Optional: Google OAuth 2.0 (must match client VITE_GOOGLE_CLIENT_ID)
GOOGLE_OAUTH_CLIENT_ID=

# Optional: Local SMTP emails (if omitted in dev, Django logs emails to the console)
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=465
EMAIL_USER=
EMAIL_APP_PASSWORD=
```

### `node/.env`
```env
PORT=3000
CLIENT_URL=http://localhost:5173,http://127.0.0.1:5173
DJANGO_API_URL=http://127.0.0.1:8000
JWT_SECRET=replace-with-a-long-random-secret-key
REALTIME_INTERNAL_SECRET=replace-with-shared-internal-secret
PRESENCE_GRACE_MS=3000
```

### `client/.env`
```env
# Leave unset or /api locally to use Vite's dev proxy; set to https://<django-host> in production
VITE_API_BASE_URL=/api

# Leave unset locally to use Vite's /socket.io proxy; set to https://<node-host> in production
VITE_SOCKET_URL=

# Optional: Google OAuth Web Client ID
VITE_GOOGLE_CLIENT_ID=
```

---

## Running Tests & Code Checks

| Service | Command | What it verifies |
| :--- | :--- | :--- |
| **Django Backend** | `cd backend && python manage.py check` | Django system & configuration checks |
| **Django Test Suite** | `cd backend && python manage.py test` | Accounts, workspaces, projects, tasks, chats, friends, and notification tests *(requires running PostgreSQL)* |
| **Node.js Service** | `cd node && npm test` | Socket JWT auth, presence grace period, internal HTTP emit bridge, and project chat room eviction (`tests/socket.test.mjs`) |
| **Frontend Lint & Build** | `cd client && npm run lint && npm run build` | `oxlint` static checks and Vite production bundle build |

---

## Scheduled Tasks

WorkPilot includes a Django management command to send upcoming task deadline and overdue alerts:

```bash
python backend/manage.py send_task_deadline_notifications
```

You can run this manually or schedule it via cron / Render Cron Jobs.

---

## Production Deployment Notes (Vercel + Render + Neon)

WorkPilot is structured for split cloud hosting:
* **Frontend (Vercel):** Set Root Directory to `client`. [client/vercel.json](client/vercel.json) rewrites React Router paths to `/index.html` so direct links and page refreshes never 404. Set `VITE_API_BASE_URL`, `VITE_SOCKET_URL`, and `VITE_GOOGLE_CLIENT_ID` in Vercel Environment Variables.
* **Django API (Render):** Set `DJANGO_ENV=production`, `DJANGO_DEBUG=False`, `DATABASE_URL` (e.g., Neon PostgreSQL with `DB_SSLMODE=require`), `FRONTEND_URL`, `GOOGLE_OAUTH_CLIENT_ID`, `REALTIME_SERVER_URL`, and `REALTIME_INTERNAL_SECRET`. For emails on Render Free Web Services (where outbound SMTP ports `465`/`587` are blocked), set `EMAILJS_SERVICE_ID`, `EMAILJS_PUBLIC_KEY`, `EMAILJS_PRIVATE_KEY`, `WELCOME_MAIL_TEMP_ID`, and `FRIEND_REQ_TEMP_ID`.
* **Node.js Service (Render):** Set `CLIENT_URL`, `DJANGO_API_URL`, `JWT_SECRET` (matching Django's `DJANGO_SECRET_KEY`), and `REALTIME_INTERNAL_SECRET`.

---

## License

Licensed under the [MIT License](LICENSE). Copyright (c) 2026 Midhun M.
