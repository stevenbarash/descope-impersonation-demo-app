/**
 * backend/routes/users.js — GET /api/users
 *
 * Returns the list of all users in the Descope project so the support portal
 * can display them and let a staff member choose someone to impersonate.
 *
 * Access control:
 *   - Must be authenticated (validateSession middleware).
 *   - Must hold the "Impersonate" permission (granted via the "Support Staff"
 *     role configured in the Descope console).
 *   - The caller's own account is excluded from the list to prevent
 *     self-impersonation (which has no useful meaning and would confuse the UI).
 *
 * Pagination note:
 *   management.user.search() accepts limit and page.  For this demo we load a
 *   single page of up to 100 users.  In a production portal you would
 *   paginate or stream results.
 *
 * SDK response shape quirk:
 *   Depending on the SDK version, resp.data may be a plain array or an object
 *   with a users property.  We handle both defensively.
 */

import { Router } from 'express';
import { validateSession } from '../middleware/validateSession.js';

const router = Router();

// GET /api/users — returns all users in the project (paginated, up to 100)
// Requires a valid support staff session with the Impersonate permission
router.get('/', validateSession, async (req, res) => {
  // Double-check the Impersonate permission even though the staff member is
  // authenticated.  Permission checks should be at the resource level, not
  // just at the auth level, to follow the principle of least privilege.
  const permissions = req.tokenClaims?.permissions ?? [];
  if (!permissions.includes('Impersonate')) {
    return res.status(403).json({ error: 'You do not have the Impersonate permission' });
  }

  try {
    // Fetch up to 100 users from page 0.  The management API returns Descope
    // user objects that include userId, loginIds, name, status, roleNames,
    // userTenants, createdTime, lastLoginTime, etc.
    const resp = await req.descopeClient.management.user.search({ limit: 100, page: 0 });
    if (!resp.ok) {
      return res.status(500).json({ error: resp.error?.errorDescription ?? 'Failed to fetch users' });
    }

    // Defensively handle both possible SDK response shapes.
    // Older SDK versions returned resp.data as a plain array.
    // Newer versions may wrap it in { users: [] }.
    const allUsers = Array.isArray(resp.data) ? resp.data : (resp.data?.users ?? []);

    // Remove the requesting staff member from the list.
    const callerSub = req.tokenClaims.sub;
    let users = allUsers.filter((u) => u.userId !== callerSub);

    // Enrich each user with full details from load(loginId). management.user.search()
    // often omits customAttributes (and thus impersonation consent); load() returns
    // the full user as shown in the Descope Console User page.
    const CONCURRENCY = 10;
    const loadedByLoginId = new Map();
    for (let i = 0; i < users.length; i += CONCURRENCY) {
      const chunk = users.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(
        chunk.map((u) => {
          const loginId = u.loginIds?.[0] ?? u.email;
          return loginId ? req.descopeClient.management.user.load(loginId) : Promise.resolve({ ok: false });
        })
      );
      results.forEach((outcome, j) => {
        const loginId = chunk[j].loginIds?.[0] ?? chunk[j].email;
        if (!loginId) return;
        if (outcome.status === 'fulfilled' && outcome.value?.ok && outcome.value.data) {
          loadedByLoginId.set(loginId, outcome.value.data);
        }
      });
    }
    users = users.map((u) => {
      const loginId = u.loginIds?.[0] ?? u.email;
      const loaded = loginId ? loadedByLoginId.get(loginId) : null;
      return loaded ? { ...u, ...loaded } : u;
    });

    return res.json({ users });
  } catch (err) {
    console.error('[GET /api/users]', err);
    return res.status(500).json({ error: 'An internal error occurred' });
  }
});

export default router;
