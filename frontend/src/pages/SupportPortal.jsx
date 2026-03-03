/**
 * frontend/src/pages/SupportPortal.jsx — Support staff home page
 *
 * This is the landing page for authenticated support staff members.  It shows
 * a searchable, filterable table of all Descope project users and provides an
 * "Impersonate" button for each one.
 *
 * Flow:
 *   1. On mount, fetch GET /api/users using the staff member's session JWT.
 *      If the staff member lacks the "Impersonate" permission the backend
 *      returns 403 and we redirect to /unauthorized.
 *   2. The user table allows searching by name/email and filtering by tenant.
 *   3. Clicking "Impersonate" calls startImpersonation(user) from context,
 *      which POSTs to /api/impersonate and stores the returned JWT.
 *   4. A useEffect watches for impersonationJwt to become truthy and
 *      automatically navigates to /user-view when impersonation starts.
 *
 * The staff member's own session JWT (from getSessionToken()) is sent in the
 * Authorization header for the users fetch — this is the Descope SDK session
 * token, NOT the impersonation JWT.
 *
 * Tenant filtering:
 *   Users may belong to multiple Descope tenants.  The portal extracts a
 *   unique list of tenants from all loaded users and builds filter buttons.
 *   "No Tenant" shows users not assigned to any tenant.
 */

import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDescope, useUser, getSessionToken } from '@descope/react-sdk';
import { useImpersonation } from '../context/ImpersonationContext.jsx';
import ImpersonationBanner from '../components/ImpersonationBanner.jsx';

export default function SupportPortal() {
  const { logout } = useDescope();
  const { user } = useUser();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { startImpersonation, impersonationJwt, targetUser, loading, error } = useImpersonation();

  const [users, setUsers] = useState([]);
  const [fetchError, setFetchError] = useState(null);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [search, setSearch] = useState('');
  const [impersonatingId, setImpersonatingId] = useState(null);
  const [selectedTenant, setSelectedTenant] = useState('all');
  const [copiedId, setCopiedId] = useState(null);
  const [pendingConsentUserId, setPendingConsentUserId] = useState(null);
  const [pendingConsentLoginId, setPendingConsentLoginId] = useState(null);
  const [consentPollError, setConsentPollError] = useState(null);
  const [consentErrorUserId, setConsentErrorUserId] = useState(null);

  // Build a deduplicated list of tenants from all loaded users.
  // Used to render the tenant filter buttons above the user table.
  const tenants = useMemo(() => {
    const map = new Map();
    users.forEach((u) => {
      (u.userTenants ?? []).forEach((t) => {
        if (!map.has(t.tenantId)) {
          map.set(t.tenantId, t.tenantName || t.tenantId);
        }
      });
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [users]);

  // True if at least one user is not assigned to any tenant,
  // which triggers showing the "No Tenant" filter button.
  const hasUntenanted = useMemo(
    () => users.some((u) => !u.userTenants?.length),
    [users]
  );

  // Once impersonation starts (JWT is set and target user is set),
  // automatically navigate to /user-view to begin the support session.
  // This effect fires whenever impersonationJwt transitions from null to a value.
  useEffect(() => {
    if (impersonationJwt && targetUser) {
      navigate('/user-view');
    }
  }, [impersonationJwt, targetUser, navigate]);

  // Fetch all project users on mount using the staff member's session JWT.
  // On 403, redirect to /unauthorized (staff lacks the Impersonate permission).
  useEffect(() => {
    async function fetchUsers() {
      setLoadingUsers(true);
      setFetchError(null);
      try {
        // getSessionToken() returns the staff member's current Descope session JWT.
        // This is NOT the impersonation JWT — it's the staff's own login token.
        const token = getSessionToken();
        const res = await fetch('/api/users', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) {
          if (res.status === 403) {
            // The authenticated user does not have the Impersonate permission.
            // Redirect rather than showing an inline error to clearly separate
            // authentication (logged in) from authorization (can use this portal).
            navigate('/unauthorized', { replace: true });
            return;
          }
          throw new Error(data.error ?? 'Failed to load users');
        }
        setUsers(data.users ?? []);
      } catch (err) {
        setFetchError(err.message);
      } finally {
        setLoadingUsers(false);
      }
    }
    fetchUsers();
  }, [navigate]);

  // When redirected from the consent page with ?impersonate=<loginId>, start
  // impersonation directly once the user list has finished loading.
  useEffect(() => {
    const autoLoginId = searchParams.get('impersonate');
    if (!autoLoginId || loadingUsers || users.length === 0) return;

    // Clear the param immediately so a page refresh doesn't re-trigger.
    setSearchParams({}, { replace: true });

    const target = users.find((u) =>
      u.loginIds?.some((id) => id === autoLoginId) || u.email === autoLoginId
    );
    if (target) startImpersonation(target);
  }, [searchParams, loadingUsers, users, setSearchParams, startImpersonation]);

  // Poll for consent status on the pending user (every 5s, max 10 min)
  useEffect(() => {
    if (!pendingConsentLoginId) return;

    const loginIdToWatch = pendingConsentLoginId;
    const userIdToWatch  = pendingConsentUserId;

    let pollCount = 0;
    let consecutiveFailures = 0;
    const MAX_POLLS = 60;      // 300 seconds at 5s intervals — matches 5-min consent window
    const MAX_FAILURES = 3;

    const intervalId = setInterval(async () => {
      pollCount += 1;

      // Timeout — stop polling after 10 minutes
      if (pollCount > MAX_POLLS) {
        clearInterval(intervalId);
        setConsentErrorUserId(userIdToWatch);
        setPendingConsentUserId(null);
        setPendingConsentLoginId(null);
        setConsentPollError('Request timed out — resend the consent link.');
        return;
      }

      try {
        const token = getSessionToken();
        const res = await fetch(
          `/api/user/consent/${encodeURIComponent(loginIdToWatch)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );

        if (!res.ok) {
          consecutiveFailures += 1;
          if (consecutiveFailures >= MAX_FAILURES) {
            clearInterval(intervalId);
            setConsentErrorUserId(userIdToWatch);
            setPendingConsentUserId(null);
            setPendingConsentLoginId(null);
            setConsentPollError('Could not reach server — check your connection.');
          }
          return;
        }

        consecutiveFailures = 0;
        const data = await res.json();

        if (data.consentActive) {
          // Update this user in the local users array so the badge flips immediately
          setUsers((prev) =>
            prev.map((u) => {
              const loginId = u.loginIds?.[0] ?? u.email;
              if (loginId === loginIdToWatch) {
                return {
                  ...u,
                  customAttributes: {
                    ...(u.customAttributes ?? {}),
                    supConsentGrantTime: data.consentGrantTime,
                  },
                };
              }
              return u;
            })
          );
          clearInterval(intervalId);
          setPendingConsentUserId(null);
          setPendingConsentLoginId(null);
          setConsentPollError(null);
          setConsentErrorUserId(null);
        }
      } catch {
        consecutiveFailures += 1;
        if (consecutiveFailures >= MAX_FAILURES) {
          clearInterval(intervalId);
          setConsentErrorUserId(userIdToWatch);
          setPendingConsentUserId(null);
          setPendingConsentLoginId(null);
          setConsentPollError('Could not reach server — check your connection.');
        }
      }
    }, 5000);

    return () => clearInterval(intervalId);
  }, [pendingConsentLoginId, pendingConsentUserId]);

  const filtered = users.filter((u) => {
    const q = search.toLowerCase();
    const matchesSearch =
      u.name?.toLowerCase().includes(q) ||
      u.loginIds?.some((id) => id.toLowerCase().includes(q)) ||
      u.email?.toLowerCase().includes(q);
    if (!matchesSearch) return false;

    if (selectedTenant === 'all') return true;
    if (selectedTenant === 'none') return !u.userTenants?.length;
    return u.userTenants?.some((t) => t.tenantId === selectedTenant);
  });

  // Starts impersonation directly after verifying active consent.
  async function handleImpersonate(u) {
    const grantDate = getConsentStatus(u);
    const consentActive = grantDate && (Date.now() - grantDate.getTime()) < 5 * 60 * 1000;
    if (!consentActive) {
      setConsentErrorUserId(u.userId);
      setConsentPollError('Consent required — send the user a consent link first.');
      return;
    }
    setImpersonatingId(u.userId);
    await startImpersonation(u);
    setImpersonatingId(null);
  }

  // Copies a consent link for the target user to the clipboard.
  // The link goes to /consent?loginId=<email> so the user can grant consent.
  function handleRequestConsent(u) {
    const loginId = u.loginIds?.[0] ?? u.email ?? '';
    if (!loginId) return;
    const link = `${window.location.origin}/consent${loginId ? `?loginId=${encodeURIComponent(loginId)}` : ''}`;
    navigator.clipboard.writeText(link).then(() => {
      setCopiedId(u.userId);
      setTimeout(() => setCopiedId(null), 2000);
    }).catch(() => {});
    // Start watching for consent on this user
    setConsentPollError(null);
    setConsentErrorUserId(null);
    setPendingConsentUserId(u.userId);
    setPendingConsentLoginId(loginId);
  }

  // Filter users by the currently selected tenant for the stats counters.
  // The search box applies an additional text filter on top of this.
  const tenantUsers = useMemo(() => {
    if (selectedTenant === 'all') return users;
    if (selectedTenant === 'none') return users.filter((u) => !u.userTenants?.length);
    return users.filter((u) => u.userTenants?.some((t) => t.tenantId === selectedTenant));
  }, [users, selectedTenant]);

  // Count of enabled (active) users in the current tenant scope.
  const activeCount = tenantUsers.filter((u) => u.status === 'enabled').length;

  /**
   * getConsentStatus(user) — returns the consent grant time as a Date, or null.
   *
   * Reads `user.customAttributes.supConsentGrantTime` (Unix timestamp in seconds).
   * Returns null if no consent has been granted.
   */
  function getConsentStatus(user) {
    const grantTime = user.customAttributes?.supConsentGrantTime;
    if (!grantTime) return null;
    return new Date(grantTime * 1000);
  }

  return (
    <div className="min-h-screen bg-descope-dark font-sans">
      <ImpersonationBanner />

      {/* Header */}
      <header className="border-b border-descope-border bg-descope-surface/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-descope-blue/10 border border-descope-blue/20 flex items-center justify-center">
              <svg className="w-4 h-4 text-descope-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <div>
              <h1 className="text-[15px] font-bold text-descope-text tracking-tight leading-none">Support Portal</h1>
              <p className="text-[10px] text-descope-dim tracking-widest uppercase font-mono mt-0.5">Descope Impersonation</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-semibold text-descope-text">{user?.name || 'Support Staff'}</p>
              <p className="text-xs text-descope-muted font-mono">{user?.email}</p>
            </div>
            <button
              onClick={() => logout()}
              className="text-xs font-semibold text-descope-muted hover:text-descope-text px-3 py-2 rounded-lg border border-descope-border hover:border-descope-border-raised transition-all"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        {/* Page title + stats */}
        <div className="mb-8">
          <h2 className="text-2xl font-bold text-descope-text mb-1">User Management</h2>
          <p className="text-sm text-descope-muted">
            Select a user to begin an impersonation session. All actions are audited.
          </p>
          {!loadingUsers && (
            <div className="flex items-center gap-6 mt-5">
              <div className="flex items-center gap-2">
                <span className="text-2xl font-bold text-descope-blue font-mono">{tenantUsers.length}</span>
                <span className="text-[10px] text-descope-dim uppercase tracking-widest font-mono">
                  {selectedTenant === 'all' ? 'Total' : 'In Tenant'}
                </span>
              </div>
              <div className="w-px h-8 bg-descope-border" />
              <div className="flex items-center gap-2">
                <span className="text-2xl font-bold text-emerald-400 font-mono">{activeCount}</span>
                <span className="text-[10px] text-descope-dim uppercase tracking-widest font-mono">Active</span>
              </div>
              {selectedTenant !== 'all' && (
                <>
                  <div className="w-px h-8 bg-descope-border" />
                  <div className="flex items-center gap-2">
                    <span className="text-2xl font-bold text-descope-text font-mono">{users.length}</span>
                    <span className="text-[10px] text-descope-dim uppercase tracking-widest font-mono">All</span>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Tenant filter */}
        {!loadingUsers && (tenants.length > 0 || hasUntenanted) && (
          <div className="flex items-center gap-2 flex-wrap mb-5">
            <span className="text-[10px] font-bold text-descope-dim uppercase tracking-widest font-mono mr-1">Tenant</span>
            <button
              onClick={() => setSelectedTenant('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold font-mono transition-all ${
                selectedTenant === 'all'
                  ? 'bg-descope-blue text-white'
                  : 'bg-descope-surface border border-descope-border text-descope-muted hover:border-descope-border-raised hover:text-descope-text'
              }`}
            >
              All Users
            </button>
            {tenants.map((t) => (
              <button
                key={t.id}
                onClick={() => setSelectedTenant(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold font-mono transition-all ${
                  selectedTenant === t.id
                    ? 'bg-descope-blue text-white'
                    : 'bg-descope-surface border border-descope-border text-descope-muted hover:border-descope-border-raised hover:text-descope-text'
                }`}
              >
                {t.name}
              </button>
            ))}
            {hasUntenanted && (
              <button
                onClick={() => setSelectedTenant('none')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold font-mono transition-all ${
                  selectedTenant === 'none'
                    ? 'bg-descope-blue text-white'
                    : 'bg-descope-surface border border-descope-border text-descope-muted hover:border-descope-border-raised hover:text-descope-text'
                }`}
              >
                No Tenant
              </button>
            )}
          </div>
        )}

        {/* Search */}
        <div className="relative mb-5">
          <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-descope-dim" fill="none"
            stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Search users by name or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-3 bg-descope-surface border border-descope-border rounded-xl text-sm text-descope-text placeholder-descope-dim focus:outline-none focus:border-descope-blue/60 focus:ring-1 focus:ring-descope-blue/20 transition-all font-mono"
          />
        </div>

        {/* Error states */}
        {(error || fetchError) && (
          <div className="bg-red-900/20 border border-red-800/40 rounded-xl p-4 mb-5 text-red-400 text-sm font-mono">
            {error || fetchError}
          </div>
        )}

        {/* User list */}
        <div className="rounded-xl border border-descope-border overflow-hidden bg-descope-surface">
          {/* Column headers */}
          <div className="flex items-center gap-4 px-6 py-3 border-b border-descope-border bg-descope-dark">
            <div className="flex-shrink-0 w-10" />
            <div className="flex-1 min-w-0">
              <span className="text-[10px] font-bold text-descope-dim uppercase tracking-widest font-mono">User</span>
            </div>
            <div className="flex-1 min-w-0 hidden md:block">
              <span className="text-[10px] font-bold text-descope-dim uppercase tracking-widest font-mono">Login ID</span>
            </div>
            <div className="flex-shrink-0 hidden sm:block w-24">
              <span className="text-[10px] font-bold text-descope-dim uppercase tracking-widest font-mono">Status</span>
            </div>
            <div className="flex-shrink-0 hidden lg:block w-36">
              <span className="text-[10px] font-bold text-descope-dim uppercase tracking-widest font-mono">Roles</span>
            </div>
            <div className="flex-shrink-0 w-[320px]" />
          </div>

          {loadingUsers ? (
            <div className="flex items-center justify-center py-20">
              <div className="flex items-center gap-3 text-descope-muted">
                <div className="w-5 h-5 border-2 border-descope-border border-t-descope-blue rounded-full animate-spin" />
                <span className="text-sm font-mono">Loading users…</span>
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-20">
              <div className="w-12 h-12 rounded-full bg-descope-border flex items-center justify-center mx-auto mb-4">
                <svg className="w-6 h-6 text-descope-dim" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <p className="text-sm text-descope-muted font-mono">
                {search ? `No users matching "${search}"` : 'No users found.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-descope-border">
              {filtered.map((u) => (
                <div
                  key={u.userId}
                  className="flex items-center gap-4 px-6 py-4 hover:bg-descope-hover transition-colors"
                >
                  {/* Avatar */}
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-descope-blue to-purple-600 flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                    {(u.name || u.loginIds?.[0] || '?')[0].toUpperCase()}
                  </div>

                  {/* Name + userId + tenant */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-descope-text truncate">{u.name || '—'}</p>
                    <p className="text-[11px] font-mono text-descope-dim truncate">{u.userId}</p>
                    {u.userTenants?.length > 0 && (
                      <div className="flex gap-1 flex-wrap mt-0.5">
                        {u.userTenants.slice(0, 2).map((t) => (
                          <span key={t.tenantId} className="text-[10px] font-mono text-descope-amber/70 bg-descope-amber/5 border border-descope-amber/15 px-1.5 py-px rounded">
                            {t.tenantName || t.tenantId}
                          </span>
                        ))}
                        {u.userTenants.length > 2 && (
                          <span className="text-[10px] font-mono text-descope-dim">+{u.userTenants.length - 2}</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Login ID */}
                  <div className="flex-1 min-w-0 hidden md:block">
                    <p className="text-sm text-descope-secondary font-mono truncate">{u.loginIds?.[0] ?? '—'}</p>
                  </div>

                  {/* Status */}
                  <div className="flex-shrink-0 hidden sm:flex items-center gap-1.5 w-24">
                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                      u.status === 'enabled' ? 'bg-emerald-400' : 'bg-descope-dim'
                    }`} />
                    <span className={`text-xs font-mono ${
                      u.status === 'enabled' ? 'text-emerald-400' : 'text-descope-dim'
                    }`}>
                      {u.status ?? 'unknown'}
                    </span>
                  </div>

                  {/* Roles */}
                  <div className="flex-shrink-0 hidden lg:flex gap-1 w-36 flex-wrap">
                    {(u.roleNames ?? []).slice(0, 2).map((r) => (
                      <span key={r} className="px-2 py-0.5 bg-descope-dark border border-descope-border-raised text-descope-blue text-[11px] rounded font-mono">
                        {r}
                      </span>
                    ))}
                    {(u.roleNames ?? []).length > 2 && (
                      <span className="px-2 py-0.5 bg-descope-dark text-descope-dim text-[11px] rounded font-mono">
                        +{u.roleNames.length - 2}
                      </span>
                    )}
                  </div>

                  {/* Actions: consent badge + Request Consent + Impersonate */}
                  <div className="flex-shrink-0 flex items-center gap-2">
                    {/* Consent status badge */}
                    {(() => {
                      const grantDate = getConsentStatus(u);
                      const isActive = grantDate && (Date.now() - grantDate.getTime()) < 5 * 60 * 1000;
                      return (
                        <span className={`hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                          isActive
                            ? 'bg-emerald-400/10 border border-emerald-400/20 text-emerald-400'
                            : 'bg-descope-dark border border-descope-border text-descope-dim'
                        }`}>
                          {isActive ? 'Consent ✓' : 'No Consent'}
                        </span>
                      );
                    })()}

                    {/* Request Consent button — copies consent link to clipboard */}
                    {consentPollError && consentErrorUserId === u.userId && (
                      <span className="hidden sm:inline text-[10px] font-mono text-red-400 max-w-[120px] truncate" title={consentPollError}>
                        {consentPollError}
                      </span>
                    )}
                    <button
                      onClick={() => handleRequestConsent(u)}
                      disabled={pendingConsentUserId === u.userId}
                      title={pendingConsentUserId === u.userId ? 'Waiting for user to grant consent…' : 'Copy consent link to clipboard'}
                      className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-descope-muted hover:text-descope-text border border-descope-border hover:border-descope-border-raised rounded-lg transition-all whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {pendingConsentUserId === u.userId ? (
                        <>
                          <div className="w-3 h-3 border-2 border-descope-dim border-t-descope-blue rounded-full animate-spin" />
                          <span className="animate-pulse">Waiting…</span>
                        </>
                      ) : copiedId === u.userId ? (
                        <>
                          <svg className="w-3.5 h-3.5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                          <span className="text-emerald-400">Copied!</span>
                        </>
                      ) : (
                        <>
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                              d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                          Request Consent
                        </>
                      )}
                    </button>

                    {/* Impersonate button — now opens StepUpModal first */}
                    <button
                      onClick={() => handleImpersonate(u)}
                      disabled={loading && impersonatingId === u.userId}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-descope-blue hover:bg-blue-600 text-white text-sm font-semibold rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-95 whitespace-nowrap"
                    >
                      {loading && impersonatingId === u.userId ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          Starting…
                        </>
                      ) : (
                        <>
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                              d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                              d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                          Impersonate
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {!loadingUsers && (
          <p className="text-center text-[10px] text-descope-dim font-mono mt-4 uppercase tracking-widest">
            Showing {filtered.length} of {tenantUsers.length}{selectedTenant !== 'all' ? ` in tenant` : ''} · {users.length} total
          </p>
        )}
      </main>

    </div>
  );
}
