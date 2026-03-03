/**
 * frontend/src/pages/LoginPage.jsx — Staff authentication entry point
 *
 * This page handles the initial sign-in for support staff members.  It uses
 * the Descope React SDK's <Descope> component which renders the Descope-hosted
 * authentication flow ("sign-up-or-in" flow) as an embedded widget.
 *
 * After a successful login:
 *   - Descope issues a standard session JWT for the staff member.
 *   - The Descope AuthProvider (configured in main.jsx) stores this JWT and
 *     exposes it via getSessionToken() / useSession() / useUser() throughout
 *     the app.
 *   - This session JWT is what gets passed in Authorization headers to
 *     /api/users and /api/impersonate.
 *
 * Authorization note:
 *   Authentication here only proves identity (who you are).  Authorization
 *   (whether you can impersonate) is checked server-side by the backend when
 *   the staff member hits /api/users or /api/impersonate.  The backend
 *   reads the "Impersonate" permission from the session JWT's claims.
 *
 *   If the user signs in but lacks the "Impersonate" permission, the backend
 *   returns 403 and the SupportPortal page redirects to /unauthorized.
 *
 * Already-authenticated guard:
 *   If isAuthenticated is already true (e.g., a returning user with an active
 *   session), we redirect to "/" immediately so they skip the login screen.
 */

import { Descope, useSession } from '@descope/react-sdk';
import { useNavigate } from 'react-router-dom';
import { useEffect } from 'react';

export default function LoginPage() {
  const { isAuthenticated } = useSession();
  const navigate = useNavigate();

  // Skip the login form if the user is already authenticated (valid session cookie/token).
  useEffect(() => {
    if (isAuthenticated) navigate('/', { replace: true });
  }, [isAuthenticated, navigate]);

  return (
    <div className="min-h-screen bg-descope-dark flex items-center justify-center p-4 relative overflow-hidden font-sans">
      {/* Ambient glow blobs — decorative background elements only */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-descope-blue/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-purple-600/5 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        {/* Logo + title */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-descope-blue/10 border border-descope-blue/20 mb-5">
            <svg className="w-7 h-7 text-descope-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
          </div>
          <h1 className="text-3xl font-bold text-descope-text tracking-tight mb-2">Support Portal</h1>
          <p className="text-sm text-descope-muted">Sign in with your support staff credentials</p>
        </div>

        {/* Auth card — embeds the Descope "sign-up-or-in" flow.
            The <Descope> component handles the full auth UI (magic link, SSO, etc.)
            and calls onSuccess with the session when authentication completes. */}
        <div className="bg-descope-surface rounded-2xl border border-descope-border p-6 shadow-2xl shadow-black/40">
          <Descope
            flowId="sign-up-or-in"
            onSuccess={() => navigate('/', { replace: true })}
            onError={(e) => console.error('Auth error:', e)}
          />
        </div>

        {/* Reminder that not every Descope user can access this portal.
            Access requires the "Impersonate" permission, granted via the
            "Support Staff" role configured in the Descope console. */}
        <p className="text-center text-descope-dim text-xs font-mono mt-6">
          Requires <span className="text-descope-blue">Impersonate</span> permission to access
        </p>
      </div>
    </div>
  );
}
