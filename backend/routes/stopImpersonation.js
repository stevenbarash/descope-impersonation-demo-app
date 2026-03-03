/**
 * backend/routes/stopImpersonation.js — POST /api/stop-impersonation
 *
 * Ends an active impersonation session by exchanging the impersonation JWT
 * for a new JWT that represents only the original staff member (no act claim,
 * no drn:"DSR" designation).
 *
 * Authentication:
 *   Requires a valid staff session JWT in the Authorization header (validated by
 *   validateSession middleware). The impersonation JWT to revoke is passed in
 *   the request body as { jwt: string }.
 *
 * Why two tokens are needed:
 *   The impersonation JWT proves WHICH session to revoke, but it cannot be used
 *   to authenticate the caller because validateSession() only accepts access
 *   tokens, not refresh tokens (drn:"DS"). The staff session JWT in Authorization
 *   proves the caller is an authenticated staff member.
 *
 * After this call:
 *   - The impersonation JWT is revoked server-side.
 *   - The frontend clears the impersonation JWT from context.
 *   - The staff member's normal Descope session (managed by AuthProvider)
 *     continues uninterrupted.
 */

import { Router } from 'express';
import { validateSession } from '../middleware/validateSession.js';

const router = Router();

// POST /api/stop-impersonation
// Authorization: Bearer <staff-session-jwt>  — required, validated by validateSession
// Body: { jwt: string } — the impersonation JWT to stop
// Returns: { jwt: string } — a new JWT for the original (impersonator) user
router.post('/', validateSession, async (req, res) => {
  const { jwt } = req.body;
  if (!jwt || typeof jwt !== 'string') {
    return res.status(400).json({ error: 'jwt must be a non-empty string' });
  }

  const permissions = req.tokenClaims?.permissions ?? [];
  if (!permissions.includes('Impersonate')) {
    return res.status(403).json({ error: 'You do not have the Impersonate permission' });
  }

  // Verify the impersonation JWT belongs to this caller.
  // The act.sub claim identifies the impersonator's userId;
  // req.tokenClaims.sub is the authenticated caller's userId.
  let parsedJwt;
  try {
    const [, payloadB64] = jwt.split('.');
    const base64 = payloadB64.replace(/-/g, '+').replace(/_/g, '/');
    parsedJwt = JSON.parse(Buffer.from(base64, 'base64').toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Invalid JWT format' });
  }
  if (!parsedJwt.act?.sub) {
    return res.status(400).json({ error: 'jwt must be an impersonation JWT' });
  }
  if (parsedJwt.act?.sub !== req.tokenClaims.sub) {
    return res.status(403).json({ error: 'You may only stop your own impersonation session' });
  }

  try {
    const resp = await req.descopeClient.management.jwt.stopImpersonation(jwt);
    if (!resp.ok) {
      return res.status(400).json({ error: resp.error?.errorDescription ?? 'Stop impersonation failed' });
    }

    return res.json({ jwt: resp.data.jwt });
  } catch (err) {
    console.error('[POST /api/stop-impersonation]', err);
    return res.status(500).json({ error: 'An internal error occurred' });
  }
});

export default router;
