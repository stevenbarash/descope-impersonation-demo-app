/**
 * frontend/src/components/JwtInspector.jsx — Live JWT payload viewer
 *
 * An educational panel that decodes and displays the impersonation JWT payload
 * in real time.  It highlights the two key claims that make impersonation JWTs
 * unique compared to regular session JWTs:
 *
 *   sub     — the IMPERSONATED user's userId.  This is what the token "acts as."
 *   act.sub — the IMPERSONATOR's userId.  RFC 7519 actor claim.  Present only
 *             in impersonation JWTs; absent in normal session JWTs.
 *
 * Other notable claims shown:
 *   drn     — "DS" (designated refresh) — indicates this is a refresh token.
 *             Normal access tokens do not have this claim.  This is why
 *             validateSession() cannot be called on the impersonation JWT.
 *   iss     — issuer URL (Descope project endpoint)
 *   iat     — issued-at time (Unix seconds, displayed as a human-readable date)
 *   exp     — expiry time (Unix seconds, displayed as a human-readable date)
 *
 * The component also accepts meData (from GET /api/me) to show the resolved
 * human-readable names for both sub and act.sub, since the raw JWT only
 * contains opaque userId strings.
 *
 * Props:
 *   jwt    — the raw impersonation JWT string (base64url-encoded)
 *   meData — optional response from GET /api/me:
 *            { user: DescopeUser, impersonator: DescopeUser | null, claims: {...} }
 */

import { useMemo, useState } from 'react';

/**
 * Decode the JWT payload section (middle of the three base64url segments)
 * without signature verification.  Used only for display purposes.
 */
function decodeJwtPayload(jwt) {
  try {
    // JWT format: header.payload.signature — all three are base64url-encoded.
    // base64url uses - and _ instead of + and /; replace them before decoding.
    const base64 = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(base64));
  } catch {
    return null;
  }
}

/**
 * ClaimRow — renders a single JWT claim as a labeled key-value pair.
 * highlight=true is used for the impersonation-specific claims (sub, act.sub)
 * to draw attention to them as the most important claims in the token.
 */
function ClaimRow({ label, value, highlight }) {
  return (
    <div className={`rounded-lg p-3 ${highlight ? 'bg-descope-amber/5 border border-descope-amber/20' : 'bg-descope-dark'}`}>
      <p className={`text-[10px] font-bold uppercase tracking-widest mb-1.5 font-mono ${highlight ? 'text-descope-amber/60' : 'text-descope-dim'}`}>
        {label}
      </p>
      <p className={`text-xs font-mono break-all leading-relaxed ${highlight ? 'text-[#F0C070]' : 'text-descope-blue'}`}>
        {typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value ?? '—')}
      </p>
    </div>
  );
}

function DecodedJwt({ claims }) {
  const [copied, setCopied] = useState(false);
  const json = JSON.stringify(claims, null, 2);

  function copy() {
    navigator.clipboard.writeText(json).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div className="rounded-lg bg-descope-dark border border-descope-border overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-descope-border">
        <p className="text-[10px] font-bold text-descope-dim uppercase tracking-widest font-mono">
          Decoded Payload
        </p>
        <button
          onClick={copy}
          className="flex items-center gap-1 text-[10px] font-mono font-semibold text-descope-dim hover:text-descope-text transition-colors"
        >
          {copied ? (
            <>
              <svg className="w-3 h-3 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="p-3 text-[11px] font-mono text-descope-blue leading-relaxed overflow-x-auto whitespace-pre-wrap break-all">
        {json}
      </pre>
    </div>
  );
}

export default function JwtInspector({ jwt, meData }) {
  // Decode the JWT payload once when the JWT changes.  useMemo avoids
  // re-parsing the base64 string on every render.
  const claims = useMemo(() => (jwt ? decodeJwtPayload(jwt) : null), [jwt]);

  // Do not render if there is no active impersonation JWT or decoding failed.
  if (!jwt || !claims) return null;

  // sub = impersonated user's userId (what the token "acts as").
  const impersonatedSub = claims.sub;

  // act.sub = impersonator's userId (present only in impersonation JWTs).
  // null for normal session JWTs.
  const impersonatorSub = claims.act?.sub ?? null;

  return (
    <div className="bg-descope-surface rounded-xl border border-descope-border overflow-hidden font-sans">
      <div className="px-4 py-3.5 border-b border-descope-border flex items-center gap-2 bg-descope-dark">
        <svg className="w-3.5 h-3.5 text-descope-dim" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
        <h3 className="font-bold text-descope-text text-xs uppercase tracking-widest font-mono">JWT Inspector</h3>
      </div>

      <div className="px-4 py-4 space-y-4">
        {/* Section 1: the two claims that define impersonation (highlighted in amber) */}
        <div>
          <p className="text-[10px] font-bold text-descope-dim uppercase tracking-widest mb-2 font-mono">
            Impersonation Claims
          </p>
          <div className="space-y-2">
            {/* sub = the person being impersonated */}
            <ClaimRow label="sub (impersonated user)" value={impersonatedSub} highlight />
            {/* act.sub is only present in impersonation JWTs, not normal session JWTs */}
            {impersonatorSub && (
              <ClaimRow label="act.sub (impersonator)" value={impersonatorSub} highlight />
            )}
          </div>
        </div>

        {/* Section 2: human-readable names resolved via GET /api/me (management API lookup) */}
        {meData && (
          <div>
            <p className="text-[10px] font-bold text-descope-dim uppercase tracking-widest mb-2 font-mono">
              Resolved Identities
            </p>
            <div className="space-y-2">
              {/* Translate the opaque userId in sub into a display name or email */}
              <ClaimRow
                label="Impersonated User"
                value={meData.user?.name || meData.user?.loginIds?.[0] || impersonatedSub}
              />
              {/* Translate the opaque userId in act.sub into the staff member's identity */}
              {meData.impersonator && (
                <ClaimRow
                  label="Impersonator (Support Staff)"
                  value={meData.impersonator?.name || meData.impersonator?.loginIds?.[0] || impersonatorSub}
                />
              )}
            </div>
          </div>
        )}

        {/* Section 3: standard JWT claims */}
        <div>
          <p className="text-[10px] font-bold text-descope-dim uppercase tracking-widest mb-2 font-mono">
            Token Claims
          </p>
          <div className="space-y-2">
            <ClaimRow label="iss (issuer)" value={claims.iss} />
            {/* iat and exp are Unix epoch seconds; multiply by 1000 for JavaScript Date */}
            <ClaimRow label="iat (issued at)" value={claims.iat ? new Date(claims.iat * 1000).toLocaleString() : '—'} />
            <ClaimRow label="exp (expires)" value={claims.exp ? new Date(claims.exp * 1000).toLocaleString() : '—'} />
            {/* drn:"DS" identifies this as a refresh token — the key difference from a session JWT */}
            {claims.drn && <ClaimRow label="drn" value={claims.drn} />}
            {claims.permissions?.length > 0 && (
              <ClaimRow label="permissions" value={claims.permissions.join(', ')} />
            )}
            {claims.roles?.length > 0 && (
              <ClaimRow label="roles" value={claims.roles.join(', ')} />
            )}
          </div>
        </div>

        {/* Full decoded payload for copy-paste / deeper inspection */}
        <DecodedJwt claims={claims} />
      </div>
    </div>
  );
}
