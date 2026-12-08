# WorkPilot

WorkPilot is a full-stack, real-time collaborative workspace, project management, and team communication platform. It combines structured project and task tracking with instant direct messaging, project discussions, friend connections, and real-time notifications.

---

## 🏗️ System Architecture

WorkPilot uses a decoupled three-tier architecture orchestrated via Docker Compose:

1. **Client (`/client`)**: A React Single Page Application (SPA) built with Vite, featuring local IndexedDB caching, a custom query cache bridge, and WebSocket integration for live updates.
2. **Core API (`/backend`)**: A Django & Django REST Framework (DRF) backend handling authentication, workspaces, projects, tasks, file storage, friend networks, email notifications, and business logic.
3. **Real-Time Service (`/node`)**: A dedicated Node.js & Socket.IO microservice that manages WebSocket connections, user online presence, typing indicators, live direct chats, project discussion threads, and instant notification delivery.

```text
WorkPilot-main/
├── backend/                # Django REST API & core business logic
│   ├── accounts/           # Custom user authentication, profiles, & security
│   ├── activity/           # Workspace and user activity logging
│   ├── backend/            # Project settings, URLs, & email templates
│   ├── chats/              # Direct messaging models & REST endpoints
│   ├── friends/            # Friend requests, discovery, & social graph
│   ├── notifications/      # Notification engine & deadline reminder commands
│   ├── projects/           # Project management, permissions, & discussions
│   ├── tasks/              # Task lifecycle, boards, & role-based permissions
│   └── workspaces/         # Multi-tenant workspaces, invites, files, & overviews
├── client/                 # React + Vite frontend application
│   └── src/
│       ├── components/     # Reusable UI (Chats, Friends, Settings, Modals)
│       ├── configs/        # Axios setup, API clients, IndexedDB, & realtime cache
│       ├── context/        # Global state (User, Socket, Theme, QueryCacheBridge)
│       ├── layouts/        # Global and Workspace-scoped layouts
│       ├── pages/          # Top-level views (Landing, Dashboard, Chats, Friends)
│       └── workspace/      # Role-separated views (Managers, Members, Shared)
├── node/                   # Node.js Socket.IO real-time gateway
│   └── src/
│       ├── middleware/     # Socket authentication middleware
│       ├── services/       # Internal HTTP client communicating with Django
│       └── socket/         # Handlers for chat, projectChat, presence, & notifications
└── docker-compose.yml      # Multi-container orchestration
```

---

## ✨ Key Features

### 🏢 Workspaces & Role-Based Access
* **Multi-Workspace Support**: Create workspaces, generate invitation links/requests, and switch seamlessly between teams.
* **Role Separation**: Dedicated views and permissions for **Managers** (managing members, workspace settings, and task assignments) and **Members** (focused "My Tasks" views and collaboration).
* **Workspace Analytics**: Overview dashboards with quick stats, activity feeds, and progress tracking.

### 📋 Project & Task Management
* **Projects**: Organize work into distinct projects with dedicated member panels, overviews, and status tracking.
* **Tasks**: Full task lifecycle management featuring Kanban boards and table views, filtering, status confirmation workflows, and detailed task inspectors.
* **File Management**: Upload, organize, and preview project-level and workspace-level files securely.

### 💬 Real-Time Communication & Social
* **Direct Messaging (`/chats`)**: One-on-one real-time chat with message history, avatars, and live typing indicators.
* **Project Discussions**: Threaded, real-time discussions embedded directly inside project views with authorized image/file attachments and typing indicators.
* **Friends Network (`/friends`)**: Discover people, send/accept friend requests, and invite friends directly into workspaces.
* **Live Presence**: Real-time online/offline status tracking across workspaces and chats.

### 🔔 Notifications & Caching
* **Instant & Scheduled Alerts**: Real-time WebSocket notification bell paired with a Django management command (`send_task_deadline_notifications`) and transactional emails for deadlines and invites.
* **Offline-Resilient Caching**: Custom `IndexDB.js` and `realtimeCache.js` layer syncing WebSocket events directly with client-side state.

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React, Vite, JavaScript (ES6+), CSS, Socket.IO Client, Axios, IndexedDB |
| **Core Backend** | Python, Django, Django REST Framework (DRF), Gunicorn/ASGI |
| **Real-Time Server** | Node.js, Socket.IO |
| **DevOps & Tooling** | Docker, Docker Compose, Oxlint |

---

## 🚀 Getting Started

### Prerequisites
* [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/) (Recommended)
* *Or for manual local setup:* Python 3.10+, Node.js 18+, and npm.

---

### Option 1: Run with Docker Compose (Recommended)

1. **Clone the repository:**
   ```bash
   git clone https://github.com/midhunsreekkuttan/workpilot.git
   cd workpilot
   ```

2. **Configure environment variables:**
   Create `.env` files in `backend/`, `node/`, and `client/` as required by `docker-compose.yml` (database credentials, `SECRET_KEY`, `JWT_SECRET`, CORS origins, and service URLs).

3. **Build and start all services:**
   ```bash
   docker-compose up --build
   ```

4. **Run database migrations:**
   ```bash
   docker-compose exec backend python manage.py migrate
   ```

---

### Option 2: Manual Local Development

#### 1. Django Backend (`/backend`)
```bash
cd backend
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt

python manage.py migrate
python manage.py runserver 8000
```

#### 2. Node.js Real-Time Server (`/node`)
```bash
cd node
npm install
npm start
```

#### 3. React Frontend (`/client`)
```bash
cd client
npm install
npm run dev
```

---

## 🧪 Running Tests

The codebase includes comprehensive test suites across the backend apps and the Node.js socket server:

* **Django Backend Tests:**
  ```bash
  cd backend
  python manage.py test
  ```
* **Node.js Socket Tests:**
  ```bash
  cd node
  node --test tests/socket.test.mjs
  ```

---

## ⏰ Scheduled Background Tasks

To trigger automated task deadline reminder notifications, run or schedule via cron:
```bash
python backend/manage.py send_task_deadline_notifications
```