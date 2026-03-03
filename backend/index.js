/**
 * backend/index.js — Express server entry point
 *
 * This file bootstraps the API server that supports the Descope impersonation demo.
 * It creates a single Descope SDK client that is used for two purposes:
 *   1. SESSION validation — verifying the support staff's normal login JWT
 *      (used in validateSession middleware for protected routes).
 *   2. MANAGEMENT operations — calling the management API to:
 *        - list all users (GET /api/users)
 *        - start impersonation and obtain the impersonation JWT (POST /api/impersonate)
 *        - stop impersonation and get back the staff's original JWT (POST /api/stop-impersonation)
 *        - look up user details by userId (GET /api/me)
 *        - perform admin actions on a user account (POST /api/user/*)
 *
 * The management key must be kept server-side only — it grants unrestricted
 * access to the Descope project and must never be exposed to the browser.
 *
 * High-level impersonation flow:
 *   Support staff logs in → gets a normal session JWT
 *   → POST /api/impersonate (staff's session JWT in Authorization header)
 *   → backend calls management.jwt.impersonate() → returns impersonation refresh JWT
 *   → frontend stores that JWT in React context
 *   → frontend sends that JWT to GET /api/me to resolve both identities
 *   → POST /api/stop-impersonation → backend calls management.jwt.stopImpersonation()
 *      → returns a new JWT for the original staff user
 */

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import DescopeClient from '@descope/node-sdk';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';

import usersRouter from './routes/users.js';
import impersonateRouter from './routes/impersonate.js';
import stopImpersonationRouter from './routes/stopImpersonation.js';
import meRouter from './routes/me.js';
import userActionsRouter from './routes/userActions.js';
import consentGrantRouter from './routes/consentGrant.js';

const app = express();
const PORT = process.env.PORT || 3001;

// Initialize the Descope client with BOTH a projectId and a managementKey.
// projectId alone gives you session validation.
// managementKey additionally unlocks the management API (user CRUD, JWT impersonation, etc.).
// This client is exported so tests or other modules can import it directly.
export const descopeClient = DescopeClient({
  projectId: process.env.DESCOPE_PROJECT_ID,
  managementKey: process.env.DESCOPE_MANAGEMENT_KEY,
});

// Allow requests from the Vite dev server (port 5173). credentials:true is
// required if you ever send cookies; here we use Authorization headers instead.
// The origin can be overridden via the CORS_ORIGIN environment variable to
// support staging or production deployments without changing code.
const corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173';
app.use(helmet());
app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(express.json());

// Attach the Descope client to req so every route handler can call
// req.descopeClient without importing it directly. This keeps routes testable
// (you can inject a mock client in tests).
app.use((req, _res, next) => {
  req.descopeClient = descopeClient;
  next();
});

// General rate limit: 100 requests per minute per IP for all /api routes
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later' },
});

// Stricter limit for impersonation: 20 requests per minute per IP
const impersonateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many impersonation requests, please try again later' },
});

// Consent grant: 10 requests per minute per IP — prevents token-flooding consent window
const consentGrantLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many consent requests, please try again later' },
});

app.use('/api', apiLimiter);
app.use('/api/impersonate', impersonateLimiter);
app.use('/api/consent/grant', consentGrantLimiter);

// --- Route registration ---
// Each router is focused on a single responsibility in the impersonation lifecycle.
app.use('/api/users', usersRouter);                    // list all project users (requires Impersonate permission)
app.use('/api/impersonate', impersonateRouter);         // start impersonation → returns impersonation JWT
app.use('/api/stop-impersonation', stopImpersonationRouter); // end impersonation → returns original user JWT
app.use('/api/me', meRouter);                          // resolve identities from any JWT (session or impersonation)
app.use('/api/user', userActionsRouter);               // admin actions: deactivate, activate, logout, expire-password
app.use('/api/consent/grant', consentGrantRouter);  // target user grants consent

// Simple health probe used by the Vite dev server proxy health check.
app.get('/health', (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
