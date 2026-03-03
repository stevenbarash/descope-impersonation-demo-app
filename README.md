# Impersonate Demo

A support staff portal demo built with [Descope](https://descope.com) that showcases the user impersonation API. Support staff can log in, browse all users in a project, impersonate any of them, and perform account management actions — all backed by live Descope management API calls.

## What It Does

- **Support Portal** — searchable user list with one-click impersonation
- **User View** — full profile of the impersonated user with support actions (deactivate, activate, force logout, expire password)
- **Bank App** — simulated customer application viewed as the impersonated user, with a support tools side panel
- **Impersonation Banner** — persistent indicator showing who is impersonating whom, with a Stop button
- **JWT Inspector** — live view of the impersonation JWT claims (`sub`, `act.sub`, `drn`, `iat`, `exp`)

## Prerequisites

- **Node.js** 18 or later
- A **Descope** account at [app.descope.com](https://app.descope.com) with:
  - A project (you'll need the **Project ID**)
  - A **Management Key** (Company → Management Keys)
  - At least one user assigned the `Support Staff` role (see [Descope Setup](#descope-setup))

## Setup

### 1. Clone the repo

```bash
git clone <repo-url>
cd impersonate-demo
```

### 2. Configure the backend

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env` and fill in your values:

```
DESCOPE_PROJECT_ID=P2rXXXXXXXXXXXXXXXXXXXXXX
DESCOPE_MANAGEMENT_KEY=K2rXXXXXXXXXXXXXXXXXXXXXX
```

`CORS_ORIGIN` defaults to `http://localhost:5173` and can be left as-is for local development.

### 3. Configure the frontend

```bash
cp frontend/.env.example frontend/.env
```

Edit `frontend/.env`:

```
VITE_DESCOPE_PROJECT_ID=P2rXXXXXXXXXXXXXXXXXXXXXX
```

This is the same Project ID from step 2.

### 4. Install dependencies

```bash
npm run install:all
```

### 5. Run

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Log in with a user that has the `Support Staff` role to access the portal.

## Descope Setup

In your [Descope console](https://app.descope.com):

1. **Create the `Support Staff` role** (Authorization → Roles → Create Role)
   - Add the **`Impersonate`** permission to this role

2. **Assign the role to support staff users** (User Management → select user → Roles → add `Support Staff`)

3. **Create test users** to impersonate — any regular users in your project will appear in the portal.

> The user you log in with must have the `Support Staff` role. All other users (without this role) can be impersonated.

## How Impersonation Works

```
Staff logs in (Descope AuthProvider)
  → staff session JWT stored by SDK

Staff clicks "Impersonate" on a user
  → POST /api/impersonate (Authorization: staff session JWT)
  → backend calls management.jwt.impersonate()
  → returns impersonation JWT { sub: targetUserId, act.sub: staffUserId, drn: "DS" or "DSR" }
  → stored in React context (ImpersonationContext)

Staff views the user's profile and bank app
  → GET /api/me (Authorization: staff JWT, X-Impersonation-Token: impersonation JWT)
  → backend decodes both identities, returns user + impersonator objects

Staff performs support actions (deactivate, etc.)
  → POST /api/user/deactivate (Authorization: staff JWT)
  → uses staff's own session, not the impersonation JWT

Staff clicks "Stop"
  → POST /api/stop-impersonation (Authorization: staff JWT, body: impersonation JWT)
  → backend calls management.jwt.stopImpersonation() — revokes the token server-side
  → impersonation JWT cleared from context, staff returns to portal
```

## What's Real vs Simulated

**Backed by live Descope API calls:**
- User list (all users in your project)
- Impersonation JWT with real `sub`, `act.sub`, `drn`, `iat`, `exp` claims
- Identity resolution via `/api/me` (user name, email, status, created time, last login)
- Account status (enabled/disabled) updated live after deactivate/activate actions
- All support actions: deactivate, activate, force logout, expire password

**Simulated (generated client-side from a hash of the user's real userId):**
- Bank account balances and card number
- Transaction history (merchant names, amounts, dates)

## Project Structure

```
impersonate-demo/
├── backend/
│   ├── index.js                    # Express server, Descope client, rate limiting
│   ├── middleware/
│   │   └── validateSession.js      # JWT verification middleware
│   ├── routes/
│   │   ├── users.js                # GET  /api/users
│   │   ├── impersonate.js          # POST /api/impersonate
│   │   ├── stopImpersonation.js    # POST /api/stop-impersonation
│   │   ├── me.js                   # GET  /api/me
│   │   └── userActions.js          # POST /api/user/{deactivate,activate,logout,expire-password}
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── main.jsx                # AuthProvider setup
│   │   ├── App.jsx                 # Routes + ImpersonationProvider
│   │   ├── context/
│   │   │   └── ImpersonationContext.jsx  # Impersonation JWT state
│   │   ├── components/
│   │   │   ├── ImpersonationBanner.jsx   # Persistent session indicator
│   │   │   └── JwtInspector.jsx          # Live JWT claim viewer
│   │   └── pages/
│   │       ├── LoginPage.jsx       # Descope login widget
│   │       ├── SupportPortal.jsx   # User list + impersonation trigger
│   │       ├── UserView.jsx        # User profile + support actions
│   │       └── BankApp.jsx         # Simulated bank app (impersonated view)
│   └── .env.example
└── package.json                    # Root scripts: dev, install:all
```

## API Reference

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| `GET` | `/api/users` | Session JWT + Impersonate permission | List all project users |
| `POST` | `/api/impersonate` | Session JWT + Impersonate permission | Start impersonation, returns impersonation JWT |
| `POST` | `/api/stop-impersonation` | Session JWT + Impersonate permission | Revoke impersonation JWT |
| `GET` | `/api/me` | Session JWT (+ optional `X-Impersonation-Token`) | Resolve user identity from JWT |
| `POST` | `/api/user/deactivate` | Session JWT + Impersonate permission | Disable user account |
| `POST` | `/api/user/activate` | Session JWT + Impersonate permission | Enable user account |
| `POST` | `/api/user/logout` | Session JWT + Impersonate permission | Revoke all user sessions |
| `POST` | `/api/user/expire-password` | Session JWT + Impersonate permission | Force password reset on next login |

## Token Model

This app uses two separate tokens simultaneously:

| Token | Source | Used for |
|-------|--------|----------|
| **Staff session JWT** | Descope `AuthProvider` / `getSessionToken()` | All management actions — proves who is acting |
| **Impersonation JWT** | `POST /api/impersonate` response | Passed to `/api/me` to resolve the dual identity |

The impersonation JWT has `drn: "DS"` or `"DSR"` depending on SDK version — do not use `drn` to detect impersonation JWTs, use `act.sub` instead (impersonation JWTs always have it; regular session JWTs never do). It cannot be validated with `validateSession()` and is decoded by the backend using base64url decoding, not JWKS verification.
