# Attendance Management System (Separate Frontend + Node.js Backend)

Multi-user Attendance Management System with **separate `frontend/` (React + Vite)** and **`backend/` (Node.js + Express + SQLite)** folders, role-based access control (RBAC), Super Admin Panel, Website & Login Customization, 10-Style Theme Engine, Immutable Activity Logs, Employee Details & 86mm × 110mm Corporate ID Cards, Previous-Date & Bulk/Individual Attendance, Calendar, and Overall Attendance Reports (PDF & Excel).

---

## Project Structure

```
attendance-system/
├── backend/                     # Node.js + Express + SQLite REST API
│   ├── .env.example
│   ├── package.json
│   ├── scripts/
│   │   └── seed-super-admin.mjs # Initial Super Admin seed script
│   └── src/
│       ├── config.js
│       ├── server.js
│       ├── db/
│       │   ├── connection.js
│       │   ├── schema.sql
│       │   └── seedDefaults.js
│       ├── middleware/
│       │   └── auth.js          # JWT + RBAC middleware
│       ├── routes/
│       │   ├── auth.js
│       │   ├── employees.js
│       │   ├── attendance.js
│       │   ├── settings.js
│       │   ├── roles.js
│       │   ├── users.js
│       │   └── logs.js
│       └── utils/
│           ├── audit.js
│           └── crypto.js        # scrypt password hashing + JWT
├── frontend/                    # React + Vite SPA
│   ├── .env.example
│   ├── package.json
│   ├── vite.config.js           # Dev proxy /api -> http://localhost:5000
│   ├── index.html
│   └── src/
│       ├── App.jsx
│       ├── style.css
│       ├── pdf.js
│       ├── utils.js
│       ├── lib/
│       │   ├── api.js
│       │   ├── permissions.js
│       │   └── themes.js
│       └── components/
└── README.md
```

---

## Setup Instructions

### 1. Backend Setup (`backend/`)

```bash
cd backend
npm install
cp .env.example .env
```

Edit `backend/.env` if you want a custom `JWT_SECRET` or port (`PORT=5000`).  
Initialize the SQLite database tables, default roles, permissions, themes, and initial Super Admin (`admin` / `Admin@1` from `.env`):

```bash
npm run seed:admin
npm run dev
```

The backend runs on `http://localhost:5000`.

### 2. Frontend Setup (`frontend/`)

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

The frontend runs on `http://localhost:5173` and automatically proxies `/api` and `/uploads` requests to `http://localhost:5000`.

To create a production build of the frontend:

```bash
cd frontend
npm run build
```

---

## Security Highlights

- Passwords are stored exclusively as salted `scrypt` hashes (`salt:hash`) in SQLite `users.password_hash` — never in plain text.
- No hardcoded passwords or backend secrets exist anywhere in `frontend/src/`.
- Public user registration is disabled; only authorized admins via the Super Admin Panel can create accounts.
- Every API route validates JWT tokens and enforces exact role permissions (including `attendance.previous_date`, Super Admin protection, and immutable `activity_logs`).
