/**
 * frontend/src/pages/UserView.jsx — Support staff dashboard for a specific user
 *
 * Rendered after impersonation starts.  Shows the impersonated user's profile,
 * available support actions, an audit log, and the JWT inspector.
 *
 * This page uses TWO different tokens for different purposes:
 *
 *   1. impersonationJwt (from ImpersonationContext) — used ONLY for GET /api/me.
 *      /api/me decodes the JWT's sub (impersonated user) and act.sub (impersonator)
 *      to resolve both user objects from the management API.  This is the only
 *      endpoint that accepts the impersonation JWT directly.
 *
 *   2. getSessionToken() — the staff member's own Descope session JWT — used for
 *      ALL management action calls (deactivate, activate, logout, expire-password).
 *      These actions are performed BY the staff member ON the target user.
 *      The backend validates the staff JWT (not the impersonation JWT) for these
 *      endpoints and checks for the Impersonate permission.
 *
 * Guard: if impersonationJwt is null (impersonation ended or page reloaded), the
 * component redirects back to "/" so the user can't see an empty view.
 *
 * Audit log:
 *   Entries are stored locally in React state (not persisted).  Each entry
 *   records the action, who performed it (act.sub / impersonator), who it was
 *   performed on (sub / impersonated user), and a timestamp.  The sub and
 *   act.sub values come from meData, which was resolved via /api/me.
 *
 * After deactivate/activate actions, /api/me is re-fetched so the status badge
 * reflects the new account state without requiring a page reload.
 */

import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useImpersonation } from '../context/ImpersonationContext.jsx';
import { getSessionToken } from '@descope/react-sdk';
import ImpersonationBanner from '../components/ImpersonationBanner.jsx';
import JwtInspector from '../components/JwtInspector.jsx';

function ActionButton({ id, label, description, icon, pending, danger, onClick }) {
  return (
    <button
      onClick={onClick}
      disabled={!!pending}
      className={`flex items-start gap-3 p-4 border rounded-lg text-left transition-all disabled:opacity-60 group ${
        danger
          ? 'bg-red-900/10 border-red-800/30 hover:border-red-700/50 hover:bg-red-900/20'
          : 'bg-descope-dark border-descope-border hover:border-descope-border-raised hover:bg-descope-hover'
      }`}
    >
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors ${
        danger
          ? 'bg-red-900/20 border border-red-800/40 group-hover:bg-red-900/30'
          : 'bg-descope-blue/10 border border-descope-blue/20 group-hover:bg-descope-blue/15'
      }`}>
        {pending ? (
          <div className={`w-3.5 h-3.5 border-2 rounded-full animate-spin ${
            danger ? 'border-red-400/30 border-t-red-400' : 'border-descope-blue/30 border-t-descope-blue'
          }`} />
        ) : (
          <svg className={`w-4 h-4 ${danger ? 'text-red-400' : 'text-descope-blue'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            {icon}
          </svg>
        )}
      </div>
      <div className="min-w-0">
        <p className={`text-sm font-semibold ${danger ? 'text-red-300' : 'text-descope-text'}`}>{label}</p>
        <p className="text-[11px] text-descope-muted mt-0.5 leading-snug">{description}</p>
      </div>
    </button>
  );
}

export default function UserView() {
  const navigate = useNavigate();
  const { impersonationJwt, targetUser, stopImpersonation, loading } = useImpersonation();
  const [meData, setMeData] = useState(null);
  const [meError, setMeError] = useState(null);
  const [actionLog, setActionLog] = useState([]);
  const [pendingAction, setPendingAction] = useState(null);
  const [actionError, setActionError] = useState(null);

  // Guard: if impersonation is not active, redirect to the portal root.
  // This handles browser reloads (React state is lost on reload) and the case
  // where stopImpersonation() clears the JWT from context.
  useEffect(() => {
    if (!impersonationJwt) {
      navigate('/', { replace: true });
    }
  }, [impersonationJwt, navigate]);

  // Fetch the dual-identity resolution from /api/me using the impersonation JWT.
  // We send the impersonation JWT (not the staff session token) here because
  // /api/me is specifically designed to decode both sub and act.sub from any JWT.
  // meData will contain { user: impersonatedUser, impersonator: staffUser, claims }.
  useEffect(() => {
    if (!impersonationJwt) return;
    async function fetchMe() {
      try {
        const res = await fetch('/api/me', {
          headers: {
            Authorization: `Bearer ${getSessionToken()}`,
            'X-Impersonation-Token': impersonationJwt,
          },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'Failed to load session info');
        setMeData(data);
      } catch (err) {
        setMeError(err.message);
      }
    }
    fetchMe();
  }, [impersonationJwt]);

  async function handleStop() {
    await stopImpersonation();
    // Navigation back to "/" happens in ImpersonationBanner's handleStop,
    // or via the guard useEffect above when impersonationJwt becomes null.
  }

  /**
   * runAction(actionId) — executes a management action on the target user.
   *
   * Uses the staff member's OWN session token (getSessionToken()), not the
   * impersonation JWT, because these actions are performed BY the staff member.
   * The backend's validateSession middleware accepts only session JWTs, and
   * the impersonation JWT (drn:"DS") would fail that check.
   *
   * After success, appends an audit log entry using the resolved identities
   * from meData (sub = impersonated userId, act.sub = impersonator userId).
   */
  async function runAction(actionId) {
    // Prefer loginId from the management API response; fall back to what we
    // stored locally when the impersonation was started.
    const loginId = meData?.user?.loginIds?.[0] ?? targetUser?.loginIds?.[0];
    const userId = meData?.user?.userId ?? targetUser?.userId;

    // Staff member's own JWT — required by /api/user/* endpoints.
    const token = getSessionToken();
    setActionError(null);
    setPendingAction(actionId);

    const endpoints = {
      deactivate:       { path: '/api/user/deactivate',     body: { loginId } },
      activate:         { path: '/api/user/activate',       body: { loginId } },
      logout:           { path: '/api/user/logout',         body: { userId } },
      expire_password:  { path: '/api/user/expire-password', body: { loginId } },
    };

    const { path, body } = endpoints[actionId];
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Action failed');

      const labels = {
        deactivate:      'Deactivate Account',
        activate:        'Activate Account',
        logout:          'Log Out All Sessions',
        expire_password: 'Expire Password',
      };

      // Build an audit log entry with the dual-identity context.
      // performedBy = staff member's loginId (from act.sub resolved via /api/me).
      // actingAs = impersonated user's loginId (from sub resolved via /api/me).
      // sub / actSub = raw userIds for display in the "JWT Claims" section.
      const staffId = meData?.impersonator?.loginIds?.[0] ?? meData?.impersonator?.userId ?? 'Support Staff';
      const userDisplay = loginId ?? userId ?? 'User';
      setActionLog((prev) => [
        {
          id: crypto.randomUUID(),
          action: labels[actionId],
          performedBy: staffId,
          actingAs: userDisplay,
          sub: meData?.user?.userId,
          actSub: meData?.impersonator?.userId,
          ts: new Date(),
        },
        ...prev,
      ]);

      // Re-fetch /api/me after activate/deactivate so the status badge
      // reflects the updated state without a full page reload.
      // We send the impersonation JWT again (not the staff token) because
      // /api/me accepts the impersonation JWT specifically for this purpose.
      if (actionId === 'deactivate' || actionId === 'activate') {
        const meRes = await fetch('/api/me', {
          headers: {
            Authorization: `Bearer ${getSessionToken()}`,
            'X-Impersonation-Token': impersonationJwt,
          },
        });
        if (meRes.ok) setMeData(await meRes.json());
      }
    } catch (err) {
      setActionError(err.message);
    } finally {
      setPendingAction(null);
    }
  }

  const displayName = targetUser?.name || targetUser?.loginIds?.[0] || 'User';
  const displayEmail = targetUser?.loginIds?.[0] ?? '';

  return (
    <div className="min-h-screen bg-descope-dark font-sans">
      <ImpersonationBanner />

      {/* Header */}
      <header className="border-b border-descope-border bg-descope-surface/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
              <svg className="w-4 h-4 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
            </div>
            <div>
              <h1 className="text-[15px] font-bold text-descope-text tracking-tight leading-none">Customer Dashboard</h1>
              <p className="text-[10px] text-descope-dim tracking-widest uppercase font-mono mt-0.5">Impersonated view</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="text-right hidden sm:block mr-2">
              <p className="text-sm font-semibold text-descope-text">{displayName}</p>
              <p className="text-xs text-descope-muted font-mono">{displayEmail}</p>
            </div>
            <Link
              to="/bank"
              className="inline-flex items-center gap-2 px-4 py-2 bg-descope-blue hover:bg-blue-600 text-white text-sm font-semibold rounded-lg transition-all"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 22V12h6v10" />
              </svg>
              View Bank App
            </Link>
            <button
              onClick={handleStop}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2 bg-red-900/20 hover:bg-red-900/30 border border-red-800/40 hover:border-red-700/60 text-red-400 text-sm font-semibold rounded-lg disabled:opacity-50 transition-all"
            >
              {loading ? (
                <div className="w-3.5 h-3.5 border-2 border-red-400/30 border-t-red-400 rounded-full animate-spin" />
              ) : (
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
              )}
              Stop Impersonation
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: main content */}
        <div className="lg:col-span-2 space-y-6">
          {/* User profile card */}
          <div className="bg-descope-surface rounded-xl border border-descope-border p-6">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-descope-blue to-purple-600 flex items-center justify-center text-white font-bold text-2xl">
                {displayName[0]?.toUpperCase()}
              </div>
              <div>
                <h2 className="text-xl font-bold text-descope-text">{displayName}</h2>
                <p className="text-descope-muted font-mono text-sm">{displayEmail}</p>
                {meData?.user?.userId && (
                  <p className="text-[11px] text-descope-dim font-mono mt-0.5">{meData.user.userId}</p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Account Status', value: meData?.user?.status ?? '—' },
                { label: 'Created', value: meData?.user?.createdTime ? new Date(meData.user.createdTime * 1000).toLocaleDateString() : '—' },
                { label: 'Last Login', value: meData?.user?.lastLoginTime ? new Date(meData.user.lastLoginTime * 1000).toLocaleDateString() : '—' },
                { label: 'Login Count', value: meData?.user?.loginCount ?? '—' },
              ].map(({ label, value }) => (
                <div key={label} className="bg-descope-dark rounded-lg p-4 border border-descope-border">
                  <p className="text-[10px] font-bold text-descope-dim uppercase tracking-widest mb-1.5 font-mono">{label}</p>
                  <p className="text-sm font-semibold text-descope-text font-mono">{value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Support Actions */}
          <div className="bg-descope-surface rounded-xl border border-descope-border p-6">
            <div className="mb-4">
              <h3 className="font-bold text-descope-text text-xs uppercase tracking-wider font-mono">Support Actions</h3>
              <p className="text-xs text-descope-muted mt-1">
                Performed by{' '}
                <span className="text-descope-amber font-semibold font-mono">{meData?.impersonator?.loginIds?.[0] ?? 'you'}</span>
                {' '}on behalf of{' '}
                <span className="text-descope-blue font-semibold font-mono">{displayEmail || displayName}</span>
              </p>
            </div>

            {actionError && (
              <div className="mb-4 bg-red-900/20 border border-red-800/40 rounded-lg px-4 py-3 text-red-400 text-xs font-mono">
                {actionError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              {/* Deactivate / Activate toggle */}
              {(() => {
                const isEnabled = meData?.user?.status === 'enabled';
                const id = isEnabled ? 'deactivate' : 'activate';
                return (
                  <ActionButton
                    id={id}
                    label={isEnabled ? 'Deactivate Account' : 'Activate Account'}
                    description={isEnabled ? 'Disable login access for this user' : 'Re-enable login access for this user'}
                    pending={pendingAction === id}
                    danger={isEnabled}
                    onClick={() => runAction(id)}
                    icon={isEnabled
                      ? <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                      : <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    }
                  />
                );
              })()}

              {/* Log out all sessions */}
              <ActionButton
                id="logout"
                label="Log Out All Sessions"
                description="Force sign-out on all active devices"
                pending={pendingAction === 'logout'}
                onClick={() => runAction('logout')}
                icon={<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />}
              />

              {/* Expire password */}
              <ActionButton
                id="expire_password"
                label="Expire Password"
                description="Force the user to set a new password on next login"
                pending={pendingAction === 'expire_password'}
                onClick={() => runAction('expire_password')}
                icon={<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />}
              />
            </div>
          </div>

          {/* Action Log */}
          {actionLog.length > 0 && (
            <div className="bg-descope-surface rounded-xl border border-descope-amber/20 p-6">
              <div className="flex items-center gap-2 mb-4">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-descope-amber opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-descope-amber" />
                </span>
                <h3 className="font-bold text-descope-text text-xs uppercase tracking-wider font-mono">Audit Log</h3>
                <span className="ml-auto text-[10px] font-mono text-descope-dim">{actionLog.length} action{actionLog.length !== 1 ? 's' : ''}</span>
              </div>
              <div className="space-y-3">
                {actionLog.map((entry) => (
                  <div key={entry.id} className="bg-descope-dark rounded-lg border border-descope-border p-4">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <span className="text-sm font-bold text-descope-text">{entry.action}</span>
                      <span className="text-[10px] font-mono text-descope-dim flex-shrink-0">
                        {entry.ts.toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs font-mono">
                        <span className="text-descope-dim w-20 flex-shrink-0">performed by</span>
                        <span className="text-descope-amber font-semibold truncate">{entry.performedBy}</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-mono">
                        <span className="text-descope-dim w-20 flex-shrink-0">acting as</span>
                        <span className="text-descope-blue font-semibold truncate">{entry.actingAs}</span>
                      </div>
                      {entry.sub && (
                        <div className="flex items-center gap-2 text-xs font-mono pt-1 border-t border-descope-border mt-1">
                          <span className="text-descope-dim w-20 flex-shrink-0">sub</span>
                          <span className="text-descope-secondary truncate">{entry.sub}</span>
                        </div>
                      )}
                      {entry.actSub && (
                        <div className="flex items-center gap-2 text-xs font-mono">
                          <span className="text-descope-dim w-20 flex-shrink-0">act.sub</span>
                          <span className="text-descope-secondary truncate">{entry.actSub}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {meError && (
            <div className="bg-red-900/20 border border-red-800/40 rounded-xl p-4 text-red-400 text-sm font-mono">
              {meError}
            </div>
          )}
        </div>

        {/* Right: JWT Inspector */}
        <div className="lg:col-span-1">
          <JwtInspector jwt={impersonationJwt} meData={meData} />
        </div>
      </main>
    </div>
  );
}
