/**
 * frontend/src/context/ImpersonationContext.jsx — Impersonation state manager
 *
 * This React context is the single source of truth for the active impersonation
 * session on the frontend.  It stores the impersonation JWT returned by the
 * backend and exposes callbacks to start and stop impersonation.
 *
 * Why a React context (instead of, say, a Zustand store or URL param)?
 *   The impersonation JWT must be available to multiple unrelated components:
 *   the banner (ImpersonationBanner), the JWT inspector (JwtInspector), the
 *   support action views (UserView, BankApp), and the route guard in App.jsx.
 *   Context avoids prop-drilling through the entire component tree.
 *
 * State shape:
 * {
 *   impersonationJwt: string | null  — the raw impersonation JWT from POST /api/impersonate.
 *                                       Has drn:"DS" and act.sub in its payload.
 *                                       null when no impersonation is active.
 *   targetUser:       object | null  — the Descope user object of the person being
 *                                       impersonated (populated from the users list, not
 *                                       from the JWT, so it includes name and loginIds).
 *                                       null when no impersonation is active.
 *   loading:          boolean        — true while a network request is in flight.
 *   error:            string | null  — last error message, if any.
 * }
 *
 * Callbacks:
 *   startImpersonation(user) — POSTs to /api/impersonate with the staff member's
 *     own session JWT in the Authorization header.  On success, stores the
 *     returned impersonation JWT and the target user object in state.
 *
 *   stopImpersonation() — POSTs the impersonation JWT to /api/stop-impersonation.
 *     On success, clears the JWT and target user from state, effectively ending
 *     the impersonation session.  Returns true on success, false on error.
 *
 * Token identity during an active session:
 *   - Staff's normal session token (from Descope AuthProvider / getSessionToken())
 *     is used for all MANAGEMENT actions (deactivate, activate, logout, etc.)
 *     because those are actions performed BY the staff member.
 *   - The impersonationJwt is used when calling /api/me to resolve both
 *     identities from the JWT's sub and act.sub claims.
 */

import { createContext, useContext, useState, useCallback } from 'react';
import { getSessionToken } from '@descope/react-sdk';

const ImpersonationContext = createContext(null);

export function ImpersonationProvider({ children }) {
  // impersonationJwt: the refresh JWT returned by POST /api/impersonate.
  // Shape: { sub: targetUserId, act: { sub: staffUserId }, drn: "DSR", ... }
  const [impersonationJwt, setImpersonationJwt] = useState(null);

  // targetUser: the Descope user object for the person being impersonated.
  // Populated from the user list already in memory (no extra API call needed).
  const [targetUser, setTargetUser] = useState(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  /**
   * startImpersonation(user)
   * Initiates an impersonation session for the given user.
   *
   * We send the staff member's own session JWT (getSessionToken()) in the
   * Authorization header so the backend can:
   *   a) Verify the caller is authenticated (validateSession middleware).
   *   b) Read their userId (sub claim) to look up their loginId.
   *   c) Check they have the "Impersonate" permission.
   *
   * We prefer loginIds[0] (email) as targetLoginId; fall back to userId only
   * if the user has no loginId recorded.
   */
  const startImpersonation = useCallback(async (user) => {
    setLoading(true);
    setError(null);
    try {
      const sessionToken = getSessionToken();
      const res = await fetch('/api/impersonate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({ targetLoginId: user.loginIds?.[0] ?? user.userId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Impersonation failed');

      // Store the raw impersonation JWT; it contains sub=targetUserId and act.sub=staffUserId.
      setImpersonationJwt(data.jwt);
      // Store the target user object for display purposes (name, loginIds, etc.).
      setTargetUser(user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * stopImpersonation()
   * Ends the active impersonation session.
   *
   * We send the impersonation JWT (not the staff session token) to the backend
   * so it can forward it to management.jwt.stopImpersonation(), which
   * invalidates the token server-side.
   *
   * After success, we clear both impersonationJwt and targetUser from state.
   * The staff member's original Descope session (managed by AuthProvider)
   * is unaffected — they remain logged in.
   *
   * Returns true on success, false if an error occurred.
   */
  const stopImpersonation = useCallback(async () => {
    if (!impersonationJwt) {
      setError(null);
      return false;
    }
    setLoading(true);
    setError(null);
    try {
      const sessionToken = getSessionToken();
      const res = await fetch('/api/stop-impersonation', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({ jwt: impersonationJwt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Stop impersonation failed');

      // Clear both pieces of impersonation state.  Any component that depends
      // on impersonationJwt (e.g. UserView, BankApp) will re-render and
      // redirect back to the support portal.
      setImpersonationJwt(null);
      setTargetUser(null);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setLoading(false);
    }
  }, [impersonationJwt]);

  return (
    <ImpersonationContext.Provider
      value={{ impersonationJwt, targetUser, loading, error, startImpersonation, stopImpersonation }}
    >
      {children}
    </ImpersonationContext.Provider>
  );
}

/**
 * useImpersonation()
 * Convenience hook.  Returns the full context value:
 * { impersonationJwt, targetUser, loading, error, startImpersonation, stopImpersonation }
 */
export function useImpersonation() {
  const ctx = useContext(ImpersonationContext);
  if (!ctx) throw new Error('useImpersonation must be used within ImpersonationProvider');
  return ctx;
}
