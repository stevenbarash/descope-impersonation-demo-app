/**
 * backend/routes/impersonate.js — POST /api/impersonate
 *
 * Starts an impersonation session. Consent is validated manually by reading
 * the supConsentGrantTime custom attribute on the target user — consent is
 * valid if the attribute was written within the last 5 minutes (300 seconds).
 */

import { Router } from 'express';
import { validateSession } from '../middleware/validateSession.js';
import { CONSENT_WINDOW_SECONDS } from '../constants.js';

const router = Router();

// POST /api/impersonate
// Body: { targetLoginId: string }
// Returns: { jwt: string } — the impersonation refresh JWT
router.post('/', validateSession, async (req, res) => {
  const permissions = req.tokenClaims?.permissions ?? [];
  if (!permissions.includes('Impersonate')) {
    return res.status(403).json({ error: 'You do not have the Impersonate permission' });
  }

  const { targetLoginId } = req.body;
  if (!targetLoginId || typeof targetLoginId !== 'string') {
    return res.status(400).json({ error: 'targetLoginId must be a non-empty string' });
  }

  const impersonatorSub = req.tokenClaims.sub;

  try {
    // Step 1: Check consent on the target user via supConsentGrantTime attribute.
    const targetResp = await req.descopeClient.management.user.load(targetLoginId);
    if (!targetResp.ok) {
      return res.status(400).json({ error: 'Could not load target user' });
    }
    const consentGrantTime = targetResp.data?.customAttributes?.supConsentGrantTime ?? null;
    const consentActive = consentGrantTime != null &&
      (Date.now() / 1000 - consentGrantTime) < CONSENT_WINDOW_SECONDS;
    if (!consentActive) {
      return res.status(403).json({ error: 'Target user has not granted consent, or consent has expired' });
    }

    // Step 2: Resolve the impersonator's loginId from their userId.
    const impersonatorResp = await req.descopeClient.management.user.loadByUserId(impersonatorSub);
    if (!impersonatorResp.ok) {
      return res.status(500).json({ error: 'Could not load impersonator user details' });
    }
    const impersonatorLoginId = impersonatorResp.data?.loginIds?.[0];
    if (!impersonatorLoginId) {
      return res.status(500).json({ error: 'Impersonator has no loginId' });
    }
    if (impersonatorLoginId === targetLoginId) {
      return res.status(400).json({ error: 'Cannot impersonate yourself' });
    }

    // Step 3: Mint the impersonation JWT.
    // validateConsent is false — we already checked consent above.
    const resp = await req.descopeClient.management.jwt.impersonate(
      impersonatorLoginId,
      targetLoginId,
      false,
    );
    if (!resp.ok) {
      return res.status(400).json({ error: 'Impersonation failed' });
    }

    return res.json({ jwt: resp.data.jwt });
  } catch (err) {
    console.error('[POST /api/impersonate]', err);
    return res.status(500).json({ error: 'An internal error occurred' });
  }
});

export default router;
