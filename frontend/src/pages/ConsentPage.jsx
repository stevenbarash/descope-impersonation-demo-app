/**
 * frontend/src/pages/ConsentPage.jsx — Target user consent page
 *
 * A public page (no auth guard) where a target user grants consent
 * for a support staff member to impersonate them.
 *
 * The ?loginId query param is display-only — shown as a hint about
 * who requested access. The Descope flow handles authentication.
 * On success, we write supConsentGrantTime to the user's custom
 * attributes via POST /api/consent/grant.
 */

import { useState } from 'react';
import { Descope, getSessionToken } from '@descope/react-sdk';
import { useSearchParams, useNavigate } from 'react-router-dom';

export default function ConsentPage() {
  const [searchParams] = useSearchParams();
  const loginId = searchParams.get('loginId');
  const navigate = useNavigate();
  const [granted, setGranted] = useState(false);
  const [grantError, setGrantError] = useState(null);

  // Pass the current URL (including ?loginId) as the magic link redirect target.
  // Without this, Descope's magic link callback URL omits ?loginId and the page
  // loses the display context on the return trip.
  const redirectUrl = window.location.href;

  async function handleSuccess() {
    setGrantError(null);
    try {
      const token = getSessionToken();
      const res = await fetch('/api/consent/grant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Failed to record consent');
      // Redirect to the portal with a signal to auto-start impersonation.
      // If loginId is not available, fall back to a static success message.
      if (loginId) {
        navigate(`/?impersonate=${encodeURIComponent(loginId)}`);
      } else {
        setGranted(true);
      }
    } catch (err) {
      setGrantError(err.message);
    }
  }

  return (
    <div className="min-h-screen bg-descope-dark flex items-center justify-center p-4 relative overflow-hidden font-sans">
      {/* Ambient glow — matches LoginPage aesthetic */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-descope-amber/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-orange-600/5 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-descope-amber/10 border border-descope-amber/20 mb-5">
            <svg className="w-7 h-7 text-descope-amber" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
          </div>
          <h1 className="text-3xl font-bold text-descope-text tracking-tight mb-2">Support Access Request</h1>
          {loginId ? (
            <p className="text-sm text-descope-muted">
              A support staff member has requested access to{' '}
              <span className="text-descope-amber font-mono">{loginId}</span>
            </p>
          ) : (
            <p className="text-sm text-descope-muted">
              A support staff member has requested access to your account.
            </p>
          )}
        </div>

        {/* Card */}
        <div className="bg-descope-surface rounded-2xl border border-descope-border p-6 shadow-2xl shadow-black/40">
          {granted ? (
            <div className="text-center py-4">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-emerald-400/10 border border-emerald-400/20 mb-4">
                <svg className="w-6 h-6 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h2 className="text-lg font-bold text-descope-text mb-2">Consent Granted</h2>
              <p className="text-sm text-descope-muted">You can close this window. The support team has been notified.</p>
            </div>
          ) : (
            <>
              {grantError && (
                <div className="mb-4 p-3 bg-red-900/20 border border-red-800/40 rounded-lg text-red-400 text-sm font-mono">
                  {grantError}
                </div>
              )}
              <Descope
                flowId="impersonation-consent"
                redirectUrl={redirectUrl}
                onSuccess={handleSuccess}
                onError={(e) => {
                  console.error('Consent flow error:', e);
                  setGrantError('Authentication failed. Please refresh and try again.');
                }}
              />
            </>
          )}
        </div>

        <p className="text-center text-descope-dim text-xs font-mono mt-6">
          Consent is time-limited and can be revoked at any time.
        </p>
      </div>
    </div>
  );
}
