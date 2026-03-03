/**
 * backend/constants.js — Shared backend constants
 */

// How long (in seconds) consent is valid after a user grants it.
// Used in /api/impersonate (consent gate) and /api/user/consent/:loginId (polling).
export const CONSENT_WINDOW_SECONDS = 300; // 5 minutes
