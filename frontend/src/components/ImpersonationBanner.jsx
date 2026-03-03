/**
 * frontend/src/components/ImpersonationBanner.jsx — Persistent impersonation indicator
 *
 * This sticky banner is rendered at the top of every page that can be visited
 * during an active impersonation session (SupportPortal, UserView, BankApp).
 * Its purpose is to make it visually impossible for the support staff member to
 * forget they are in an impersonation session.
 *
 * It reads from two sources:
 *   - ImpersonationContext — provides the impersonation JWT and target user object.
 *     The presence of impersonationJwt is the single signal that a session is active.
 *   - Descope useUser() hook — provides the STAFF member's own user profile
 *     (name/email) so both identities can be displayed as "staffName → targetName".
 *
 * The banner renders nothing (returns null) when no impersonation is active.
 *
 * The "Stop" button calls stopImpersonation() from context which:
 *   1. POSTs the impersonation JWT to /api/stop-impersonation.
 *   2. Clears the JWT and targetUser from context.
 *   3. Navigates back to the support portal home ("/").
 */

import { useNavigate } from 'react-router-dom';
import { useImpersonation } from '../context/ImpersonationContext.jsx';
import { useUser } from '@descope/react-sdk';

export default function ImpersonationBanner() {
  // impersonationJwt: truthy only when a session is active.
  // targetUser: the user object being impersonated (name, loginIds, userId).
  const { impersonationJwt, targetUser, stopImpersonation, loading } = useImpersonation();

  // useUser() returns the STAFF MEMBER's own Descope user object (from the
  // normal AuthProvider session, not from the impersonation JWT).
  const { user: staffUser } = useUser();
  const navigate = useNavigate();

  // Nothing to show when no impersonation is in progress.
  if (!impersonationJwt || !targetUser) return null;

  // Display names with safe fallbacks in case name or loginIds are missing.
  const targetName = targetUser.name || targetUser.loginIds?.[0] || 'Unknown User';
  const staffName = staffUser?.name || staffUser?.email || 'Support Staff';

  /**
   * handleStop — ends the impersonation session and returns to the portal root.
   * stopImpersonation() returns true on success; we only navigate if it succeeded
   * to avoid navigating away from an error state.
   */
  async function handleStop() {
    const ok = await stopImpersonation();
    if (ok) navigate('/', { replace: true });
  }

  return (
    <div className="bg-[#1A0E00] border-b border-descope-amber/20 px-4 py-2.5 flex items-center justify-between gap-4 font-sans">
      <div className="flex items-center gap-3 min-w-0">
        {/* Pulsing amber dot — a strong visual cue that a privileged session is active */}
        <div className="flex-shrink-0 flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-descope-amber opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-descope-amber" />
          </span>
          <span className="font-bold text-sm text-descope-amber uppercase tracking-wider">Impersonating</span>
        </div>

        <span className="text-[#6A4010] hidden sm:block">|</span>
        {/* Show the dual-identity arrow: staffName → targetName */}
        <p className="text-sm truncate hidden sm:block text-[#C07030]">
          <span className="font-semibold text-[#E8A050]">{staffName}</span>
          <span className="text-[#8A6040]"> → </span>
          <span className="font-semibold text-[#E8A050]">{targetName}</span>
        </p>
      </div>

      {/* Stop button — disabled while the network request is in flight */}
      <button
        onClick={handleStop}
        disabled={loading}
        className="flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 bg-descope-amber/10 hover:bg-descope-amber/20 border border-descope-amber/30 hover:border-descope-amber/50 rounded-lg text-sm font-semibold text-descope-amber disabled:opacity-60 transition-all"
      >
        {loading ? (
          <div className="w-3 h-3 border-2 border-descope-amber/30 border-t-descope-amber rounded-full animate-spin" />
        ) : (
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M6 18L18 6M6 6l12 12" />
          </svg>
        )}
        Stop
      </button>
    </div>
  );
}
