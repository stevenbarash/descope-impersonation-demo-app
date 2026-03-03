/**
 * backend/middleware/validateSession.js — Session JWT guard middleware
 *
 * This middleware protects routes that should only be accessible to an
 * authenticated support staff member.  It verifies the Descope SESSION token
 * — not the impersonation JWT.
 *
 * Important distinction:
 *   - Normal session JWT: issued after the support staff logs in via Descope.
 *     validateSession() verifies its signature and expiry against Descope's JWKS.
 *   - Impersonation JWT: has drn:"DS" (refresh token designation).
 *     validateSession() CANNOT be used on it because it's a refresh token, not
 *     an access token.  That's why /api/me uses raw base64 decoding instead of
 *     validateSession().
 *
 * After successful validation, req.tokenClaims contains the decoded payload,
 * including:
 *   - sub         — the staff user's userId
 *   - permissions — array of granted permissions (e.g. ["Impersonate"])
 *   - roles       — array of role names (e.g. ["Support Staff"])
 *   - iat, exp    — issued-at and expiry timestamps
 */

// Validates the Descope session JWT from the Authorization header.
// Attaches the token claims to req.tokenClaims on success.
export async function validateSession(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }

  // Strip the "Bearer " prefix to get the raw JWT string.
  const token = authHeader.slice(7);
  try {
    // descopeClient.validateSession() fetches Descope's public JWKS (cached),
    // verifies the JWT signature, and checks expiry. It throws on failure.
    const resp = await req.descopeClient.validateSession(token);

    // resp.token is the decoded claims object.  Attach it to req so downstream
    // route handlers can read sub, permissions, roles, etc. without re-parsing.
    req.tokenClaims = resp.token;
    next();
  } catch {
    // Any validation failure (expired, tampered, wrong audience, etc.) results
    // in 401.  We intentionally swallow the error details to avoid leaking
    // information about why the token was rejected.
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }
}
