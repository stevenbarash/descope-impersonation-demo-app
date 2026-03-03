/**
 * backend/routes/me.js — GET /api/me
 *
 * Resolves the full identity (or dual identity) encoded in any JWT this app
 * issues — both normal session JWTs and impersonation JWTs.
 *
 * Why validateSession() is NOT used on the impersonation JWT:
 *   The impersonation JWT produced by management.jwt.impersonate() has the
 *   claim drn:"DSR" which designates it as a REFRESH token, not an access token.
 *   Descope's validateSession() only accepts access tokens; calling it with a
 *   refresh token throws an error.  Instead, we decode the JWT payload directly
 *   (base64url decode of the second segment) to read the claims, then use the
 *   management API to hydrate full user objects.
 *
 * Authentication model:
 *   ALL callers must present a valid staff session JWT in the Authorization header.
 *   validateSession() verifies its signature and expiry against Descope's JWKS.
 *   If impersonation is active, the impersonation JWT is passed separately in
 *   the X-Impersonation-Token header and decoded (without signature verification)
 *   to extract sub and act.sub.
 *
 * Dual-identity model:
 *   When X-Impersonation-Token is present:
 *     sub     — userId of the IMPERSONATED user
 *     act.sub — userId of the IMPERSONATOR (staff member)
 *   When X-Impersonation-Token is absent:
 *     sub     — userId of the logged-in staff member
 *     act     — absent
 *
 * Response shape:
 * {
 *   user:         Descope user object for the impersonated user (or current user)
 *   impersonator: Descope user object for the support staff, or null
 *   claims: {
 *     sub, act, permissions, roles, drn, iat, exp
 *   }
 * }
 */

import { Router } from 'express';
import { validateSession } from '../middleware/validateSession.js';

const router = Router();

/**
 * Decode the JWT payload (middle segment) without verifying the signature.
 * Used only for the impersonation JWT (drn:"DSR") which cannot be validated
 * with validateSession() because it is a refresh token, not an access token.
 * Returns the parsed claims object, or null if decoding fails.
 */
function decodeJwtClaims(jwt) {
  try {
    const base64 = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(Buffer.from(base64, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

// GET /api/me
// Authorization: Bearer <staff-session-jwt>  — required, validated by validateSession
// X-Impersonation-Token: <impersonation-jwt>  — optional, present only during impersonation
//
// If X-Impersonation-Token is present, decode it for sub/act.sub (impersonation case).
// Otherwise, decode the session JWT from Authorization (normal/non-impersonation case).
router.get('/', validateSession, async (req, res) => {
  // Prefer the impersonation JWT for identity claims; fall back to the session JWT.
  const impersonationToken = req.headers['x-impersonation-token'];
  // Use the impersonation token if present; otherwise fall back to the (already-validated) session JWT.
  const tokenToDecode = impersonationToken ?? req.headers.authorization?.slice(7);
  const claims = decodeJwtClaims(tokenToDecode);
  if (!claims) {
    return res.status(400).json({ error: 'Could not decode token' });
  }

  // When an impersonation token is provided, verify it is actually an impersonation JWT.
  // Impersonation JWTs always have an act.sub claim (the impersonator's userId).
  // Regular session JWTs do not have act, so !claims.act?.sub catches them.
  // We avoid checking drn because its exact value ("DS", "DSR", etc.) varies by SDK version.
  if (impersonationToken && !claims.act?.sub) {
    return res.status(400).json({ error: 'X-Impersonation-Token must be an impersonation JWT' });
  }
  if (impersonationToken && claims.act?.sub !== req.tokenClaims.sub) {
    return res.status(403).json({ error: 'X-Impersonation-Token does not belong to your session' });
  }

  // In an impersonation JWT: sub = impersonated user, act.sub = impersonator.
  // In a plain session JWT: sub = staff member, act = undefined.
  const userId = claims.sub;
  const impersonatorId = claims.act?.sub ?? null;

  try {
    // Fetch the primary user (impersonated user, or staff member for plain session calls).
    const userResp = await req.descopeClient.management.user.loadByUserId(userId);
    if (!userResp.ok) {
      return res.status(500).json({ error: 'Failed to load user details' });
    }

    // Only fetch the impersonator if the act.sub claim is present.
    let impersonator = null;
    if (impersonatorId) {
      const impResp = await req.descopeClient.management.user.loadByUserId(impersonatorId);
      if (impResp.ok) {
        impersonator = impResp.data;
      }
    }

    return res.json({
      user: userResp.data,
      impersonator,
      claims: {
        sub: claims.sub,
        act: claims.act ?? null,
        permissions: claims.permissions ?? [],
        roles: claims.roles ?? [],
        drn: claims.drn ?? null,
        iat: claims.iat,
        exp: claims.exp,
      },
    });
  } catch (err) {
    console.error('[GET /api/me]', err);
    return res.status(500).json({ error: 'An internal error occurred' });
  }
});

export default router;
