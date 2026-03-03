/**
 * backend/routes/consentGrant.js — POST /api/consent/grant
 *
 * Called by the ConsentPage after the target user authenticates via the
 * Descope flow. Writes the current unix timestamp to the user's
 * supConsentGrantTime custom attribute so the support portal can verify
 * consent was granted within the last 5 minutes.
 *
 * Auth: the TARGET user's session token (from onSuccess) in Authorization header.
 * No Impersonate permission required — this is the user acting on their own account.
 */

import { Router } from 'express';
import { validateSession } from '../middleware/validateSession.js';

const router = Router();

// POST /api/consent/grant
// Authorization: Bearer <target user session token>
// Returns: { ok: true }
router.post('/', validateSession, async (req, res) => {
  // req.tokenClaims.sub is the target user's userId
  const userSub = req.tokenClaims.sub;

  try {
    // Resolve the userId → loginId (updateCustomAttribute requires loginId)
    const userResp = await req.descopeClient.management.user.loadByUserId(userSub);
    if (!userResp.ok) {
      return res.status(500).json({ error: 'Could not load user details' });
    }
    const loginId = userResp.data?.loginIds?.[0];
    if (!loginId) {
      return res.status(500).json({ error: 'User has no loginId' });
    }

    // Write the current unix timestamp (seconds) to the custom attribute
    const now = Math.floor(Date.now() / 1000);
    const attrResp = await req.descopeClient.management.user.updateCustomAttribute(
      loginId,
      'supConsentGrantTime',
      now,
    );
    if (!attrResp.ok) {
      return res.status(500).json({ error: 'Failed to write consent attribute' });
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error('[POST /api/consent/grant]', err);
    return res.status(500).json({ error: 'An internal error occurred' });
  }
});

export default router;
