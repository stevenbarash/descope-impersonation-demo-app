/**
 * backend/routes/userActions.js — POST /api/user/* (admin actions)
 *
 * Provides management actions that a support staff member can take on a target
 * user's account during or outside an impersonation session.  These actions use
 * the Descope management SDK and therefore require the server-side management key.
 *
 * All routes here are protected by two middleware layers:
 *   1. validateSession — the caller must present their own valid staff session JWT.
 *      Note: even during an impersonation session the frontend sends the STAFF
 *      member's session token (from getSessionToken()) for these calls, NOT
 *      the impersonation JWT.  That is because these are actions performed BY
 *      the staff member, not as the impersonated user.
 *   2. requireImpersonatePermission — the caller must hold the "Impersonate"
 *      permission.  This prevents ordinary users who somehow obtain a session
 *      token from calling these management endpoints.
 *
 * Action summary:
 *   deactivate     — disables the user's account (they cannot log in)
 *   activate       — re-enables a previously disabled account
 *   logout         — invalidates all of the user's active sessions across all devices
 *   expire-password — forces the user to set a new password on next login
 *
 * Identifier types:
 *   deactivate / activate / expire-password accept loginId (e.g. email).
 *   logout accepts userId (the internal "U2..." identifier).
 *   These correspond to what each Descope management SDK method requires.
 *
 * Audit note:
 *   The frontend builds a local audit log entry after each successful call,
 *   capturing the staff member's loginId (from act.sub via /api/me), the
 *   impersonated user's loginId (from sub via /api/me), and a timestamp.
 *   This is a client-side demo audit log; a production system would record
 *   this server-side in a durable audit store.
 */

import { Router } from 'express';
import { validateSession } from '../middleware/validateSession.js';
import { CONSENT_WINDOW_SECONDS } from '../constants.js';

const router = Router();

/**
 * Middleware: verify the authenticated caller has the "Impersonate" permission.
 * Called after validateSession so req.tokenClaims is already populated.
 */
function requireImpersonatePermission(req, res, next) {
  const permissions = req.tokenClaims?.permissions ?? [];
  if (!permissions.includes('Impersonate')) {
    return res.status(403).json({ error: 'You do not have the Impersonate permission' });
  }
  next();
}

// POST /api/user/deactivate  { loginId }
// Disables the target user's account. They will be unable to sign in until reactivated.
router.post('/deactivate', validateSession, requireImpersonatePermission, async (req, res) => {
  const { loginId } = req.body;
  if (!loginId || typeof loginId !== 'string') return res.status(400).json({ error: 'loginId must be a non-empty string' });
  try {
    const resp = await req.descopeClient.management.user.deactivate(loginId);
    if (!resp.ok) return res.status(500).json({ error: resp.error?.errorDescription ?? 'Failed to deactivate user' });
    return res.json({ ok: true });
  } catch (err) {
    console.error('[POST /api/user/deactivate]', err);
    return res.status(500).json({ error: 'An internal error occurred' });
  }
});

// POST /api/user/activate  { loginId }
// Re-enables a previously deactivated account.
router.post('/activate', validateSession, requireImpersonatePermission, async (req, res) => {
  const { loginId } = req.body;
  if (!loginId || typeof loginId !== 'string') return res.status(400).json({ error: 'loginId must be a non-empty string' });
  try {
    const resp = await req.descopeClient.management.user.activate(loginId);
    if (!resp.ok) return res.status(500).json({ error: resp.error?.errorDescription ?? 'Failed to activate user' });
    return res.json({ ok: true });
  } catch (err) {
    console.error('[POST /api/user/activate]', err);
    return res.status(500).json({ error: 'An internal error occurred' });
  }
});

// POST /api/user/logout  { userId }
// Revokes all active sessions for the target user across every device.
// Uses userId (not loginId) because that is what logoutUser() requires.
router.post('/logout', validateSession, requireImpersonatePermission, async (req, res) => {
  const { userId } = req.body;
  if (!userId || typeof userId !== 'string') return res.status(400).json({ error: 'userId must be a non-empty string' });
  try {
    const resp = await req.descopeClient.management.user.logoutUser(userId);
    if (!resp.ok) return res.status(500).json({ error: resp.error?.errorDescription ?? 'Failed to logout user' });
    return res.json({ ok: true });
  } catch (err) {
    console.error('[POST /api/user/logout]', err);
    return res.status(500).json({ error: 'An internal error occurred' });
  }
});

// POST /api/user/expire-password  { loginId }
// Marks the user's current password as expired so they must set a new one
// the next time they attempt to sign in with a password-based flow.
router.post('/expire-password', validateSession, requireImpersonatePermission, async (req, res) => {
  const { loginId } = req.body;
  if (!loginId || typeof loginId !== 'string') return res.status(400).json({ error: 'loginId must be a non-empty string' });
  try {
    const resp = await req.descopeClient.management.user.expirePassword(loginId);
    if (!resp.ok) return res.status(500).json({ error: resp.error?.errorDescription ?? 'Failed to expire password' });
    return res.json({ ok: true });
  } catch (err) {
    console.error('[POST /api/user/expire-password]', err);
    return res.status(500).json({ error: 'An internal error occurred' });
  }
});

// GET /api/user/consent/:loginId
// Returns the consent status for a single user based on the supConsentGrantTime
// custom attribute. Consent is active if the attribute was written within the
// last 5 minutes (300 seconds).
router.get('/consent/:loginId', validateSession, requireImpersonatePermission, async (req, res) => {
  const { loginId } = req.params;
  try {
    const resp = await req.descopeClient.management.user.load(loginId);
    if (!resp.ok) return res.status(500).json({ error: resp.error?.errorDescription ?? 'Failed to load user' });
    const consentGrantTime = resp.data?.customAttributes?.supConsentGrantTime ?? null;
    const consentActive = consentGrantTime != null && (Date.now() / 1000 - consentGrantTime) < CONSENT_WINDOW_SECONDS;
    return res.json({ consentGrantTime, consentActive });
  } catch (err) {
    console.error('[GET /api/user/consent]', err);
    return res.status(500).json({ error: 'An internal error occurred' });
  }
});

export default router;

