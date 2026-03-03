/**
 * frontend/src/pages/BankApp.jsx — Simulated bank application (impersonated view)
 *
 * This page represents a fictional customer-facing banking application that a
 * support staff member is viewing AS the impersonated user.  It is meant to
 * illustrate what a real-world impersonation use case looks like end-to-end.
 *
 * =============================================================================
 * WHAT IS REAL (backed by live Descope API calls):
 * =============================================================================
 *   - The impersonation JWT itself (stored in ImpersonationContext).
 *     Its sub, act.sub, drn, iat, and exp claims are real Descope data.
 *   - The identity resolution via GET /api/me.
 *     The user object (name, loginIds, status, createdTime, etc.) comes from
 *     the Descope management API.  The impersonator object too.
 *   - Account status (enabled/disabled) — reflected live from /api/me.
 *     The "Account Disabled" banner updates immediately after a deactivate action.
 *   - All support actions (deactivate, activate, logout, expire-password).
 *     These make real management API calls via the backend.
 *   - The JWT Inspector panel — decodes and displays the actual impersonation JWT.
 *   - The audit log entries — each records real sub and act.sub values from the JWT.
 *
 * =============================================================================
 * WHAT IS SIMULATED (generated client-side, not from any real data source):
 * =============================================================================
 *   - Bank account balances (checking, savings).
 *   - Card last-four digits, expiry date.
 *   - Transaction history (merchants, amounts, categories, dates).
 *   - Quick-action buttons (Send Money, Pay Bill, Deposit, More) — UI only, no-op.
 *   - Bank navigation tabs (Transfers, Payments, Statements) — UI only, no-op.
 *
 *   All simulated data is generated deterministically from the user's real
 *   userId using a simple hash function.  The same userId always produces the
 *   same bank data, making the demo consistent across sessions.
 *
 * =============================================================================
 * DUAL-TOKEN PATTERN (same as UserView):
 * =============================================================================
 *   - impersonationJwt → used for GET /api/me only.
 *   - getSessionToken() (staff's session JWT) → used for all support actions.
 */

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useImpersonation } from '../context/ImpersonationContext.jsx';
import { getSessionToken } from '@descope/react-sdk';
import ImpersonationBanner from '../components/ImpersonationBanner.jsx';
import JwtInspector from '../components/JwtInspector.jsx';

// =============================================================================
// SIMULATED: Deterministic bank data generation
// =============================================================================
// All bank data is generated from the user's real userId so that the same user
// always sees the same (fake) account information.  The hash function produces
// a stable integer from the userId string used to seed all generated values.
function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(31, h) + str.charCodeAt(i) | 0;
  }
  return Math.abs(h);
}

// SIMULATED: Merchant pool used to generate fake transaction history.
// credit:true means the transaction is income (positive amount).
const MERCHANTS = [
  { name: 'Whole Foods Market',  category: 'Groceries',    range: [22, 180],  icon: 'grocery',       credit: false },
  { name: 'Shell Gas Station',   category: 'Fuel',          range: [45, 95],   icon: 'fuel',          credit: false },
  { name: 'Netflix',             category: 'Entertainment', range: [15, 23],   icon: 'entertainment', credit: false },
  { name: 'Amazon.com',          category: 'Shopping',      range: [20, 320],  icon: 'shopping',      credit: false },
  { name: 'Starbucks',           category: 'Food & Drink',  range: [5, 15],    icon: 'food',          credit: false },
  { name: 'Uber',                category: 'Transport',     range: [8, 45],    icon: 'transport',     credit: false },
  { name: 'Spotify',             category: 'Entertainment', range: [10, 16],   icon: 'entertainment', credit: false },
  { name: 'CVS Pharmacy',        category: 'Health',        range: [8, 90],    icon: 'health',        credit: false },
  { name: 'Target',              category: 'Shopping',      range: [28, 200],  icon: 'shopping',      credit: false },
  { name: 'Electric Bill',       category: 'Utilities',     range: [80, 180],  icon: 'utilities',     credit: false },
  { name: 'Apple Store',         category: 'Shopping',      range: [2, 30],    icon: 'shopping',      credit: false },
  { name: 'Payroll Deposit',     category: 'Income',        range: [3200, 6800], icon: 'income',      credit: true  },
];

const CAT_STYLE = {
  grocery:       'text-emerald-400 bg-emerald-400/10 border-emerald-400/20',
  fuel:          'text-orange-400 bg-orange-400/10 border-orange-400/20',
  entertainment: 'text-purple-400 bg-purple-400/10 border-purple-400/20',
  shopping:      'text-blue-400 bg-blue-400/10 border-blue-400/20',
  food:          'text-amber-400 bg-amber-400/10 border-amber-400/20',
  transport:     'text-cyan-400 bg-cyan-400/10 border-cyan-400/20',
  health:        'text-pink-400 bg-pink-400/10 border-pink-400/20',
  utilities:     'text-yellow-400 bg-yellow-400/10 border-yellow-400/20',
  income:        'text-emerald-400 bg-emerald-400/10 border-emerald-400/20',
};

function CatIcon({ icon }) {
  const icons = {
    grocery:       <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />,
    fuel:          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 10h10v8H3V10zM3 6V5a1 1 0 011-1h5a1 1 0 011 1v1M13 10V6l3 3m0 0v7a1 1 0 01-1 1h-1" />,
    entertainment: <><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></>,
    shopping:      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />,
    food:          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />,
    transport:     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />,
    health:        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />,
    utilities:     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />,
    income:        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 11l5-5m0 0l5 5m-5-5v12" />,
  };
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      {icons[icon]}
    </svg>
  );
}

/**
 * SIMULATED: generateBankData(userId)
 * Produces a consistent, fictional bank profile seeded from the user's real userId.
 * Because the userId is a real Descope value, the same user always gets the same
 * fake balance and transactions — making the demo reproducible.
 * None of these numbers come from any real financial system.
 */
function generateBankData(userId) {
  const h = hash(userId);

  // SIMULATED: checking balance between $1,000 and $50,000.
  const balance  = 1000 + (h % 49000);

  // SIMULATED: savings balance — different seed ('sav' suffix) so it differs from checking.
  const savings  = 500  + (hash(userId + 'sav') % 29500);

  // SIMULATED: last four digits of a fictional debit card number.
  const lastFour = String(1000 + (h % 9000)).slice(-4);

  // SIMULATED: card expiry month (01–12) and year (26–29).
  const expMonth = String(1 + (h % 12)).padStart(2, '0');
  const expYear  = String(26 + (h % 4));

  // SIMULATED: 10 fake transactions, each with a deterministic merchant,
  // amount, and date based on the userId and the transaction index.
  const txns = [];
  for (let i = 0; i < 10; i++) {
    const s = hash(userId + String(i));
    const m = MERCHANTS[s % MERCHANTS.length];
    const [min, max] = m.range;
    const amount = min + (hash(userId + String(i * 13)) % (max - min));
    const date = new Date();
    date.setDate(date.getDate() - (i * 2 + (s % 3)));
    txns.push({ id: i, merchant: m.name, category: m.category, icon: m.icon, amount, credit: m.credit, date });
  }

  return { balance, savings, lastFour, expMonth, expYear, transactions: txns };
}

// --- Support panel action button ---
function SidePanelAction({ label, pending, danger, onClick }) {
  return (
    <button
      onClick={onClick}
      disabled={!!pending}
      className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all disabled:opacity-50 ${
        danger
          ? 'bg-red-900/10 border-red-800/30 hover:bg-red-900/20 text-red-400'
          : 'bg-descope-dark border-descope-border hover:border-descope-border-raised text-descope-text hover:bg-descope-hover'
      }`}
    >
      {pending ? (
        <div className={`w-3 h-3 border-2 rounded-full animate-spin flex-shrink-0 ${
          danger ? 'border-red-400/30 border-t-red-400' : 'border-descope-blue/30 border-t-descope-blue'
        }`} />
      ) : (
        <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${danger ? 'bg-red-400' : 'bg-descope-blue'}`} />
      )}
      {label}
    </button>
  );
}

// --- Main component ---
export default function BankApp() {
  const navigate = useNavigate();
  const { impersonationJwt, targetUser, stopImpersonation, loading } = useImpersonation();

  // REAL: meData is fetched from /api/me using the impersonation JWT.
  // Contains the resolved user and impersonator objects from the management API.
  const [meData, setMeData] = useState(null);
  const [meError, setMeError] = useState(null);

  const [showPanel, setShowPanel] = useState(false);

  // REAL: action log populated from live support actions.
  // Entries include real sub and act.sub values from the impersonation JWT.
  const [actionLog, setActionLog] = useState([]);

  const [pendingAction, setPendingAction] = useState(null);
  const [actionError, setActionError] = useState(null);

  // Guard: redirect home if no active impersonation session.
  // This handles page reloads (React state is lost) and post-stop navigation.
  useEffect(() => {
    if (!impersonationJwt) navigate('/', { replace: true });
  }, [impersonationJwt, navigate]);

  // REAL: fetch dual-identity data using the impersonation JWT.
  // /api/me decodes sub (impersonated user) and act.sub (impersonator) from the JWT
  // then returns full user objects from the management API.
  // We send the impersonation JWT (not the staff session token) because /api/me
  // specifically handles both token types via raw base64 decoding.
  useEffect(() => {
    if (!impersonationJwt) return;
    fetch('/api/me', {
      headers: {
        Authorization: `Bearer ${getSessionToken()}`,
        'X-Impersonation-Token': impersonationJwt,
      },
    })
      .then((r) => {
      if (!r.ok) return r.json().then((d) => { throw new Error(d.error ?? 'Failed to load session info'); });
      return r.json();
    })
      .then(setMeData)
      .catch((err) => setMeError(err.message));
  }, [impersonationJwt]);

  /**
   * REAL: runAction(actionId)
   * Executes a management action on the target user.
   *
   * Uses the staff member's session token (getSessionToken()), NOT the
   * impersonation JWT.  The /api/user/* endpoints require a validated session
   * JWT from the staff member, not the impersonation refresh token.
   *
   * After deactivate/activate, re-fetches /api/me with the impersonation JWT
   * so that isDisabled reflects the new account status immediately.
   */
  async function runAction(actionId) {
    const loginId = meData?.user?.loginIds?.[0] ?? targetUser?.loginIds?.[0];
    const userId  = meData?.user?.userId ?? targetUser?.userId;

    // REAL: staff member's session JWT — used for authenticated management calls.
    const token   = getSessionToken();
    setActionError(null);
    setPendingAction(actionId);

    const map = {
      deactivate:      { path: '/api/user/deactivate',      body: { loginId } },
      activate:        { path: '/api/user/activate',        body: { loginId } },
      logout:          { path: '/api/user/logout',          body: { userId } },
      expire_password: { path: '/api/user/expire-password', body: { loginId } },
    };
    const labels = { deactivate: 'Deactivate Account', activate: 'Activate Account', logout: 'Log Out All Sessions', expire_password: 'Expire Password' };
    try {
      const res = await fetch(map[actionId].path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(map[actionId].body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Action failed');

      // REAL: audit log entry using real identity data from the impersonation JWT.
      // performedBy = impersonator loginId (act.sub resolved via /api/me).
      // actingAs = impersonated user loginId (sub resolved via /api/me).
      // sub and actSub = raw userId strings from the JWT.
      setActionLog((prev) => [{
        id: crypto.randomUUID(),
        action: labels[actionId],
        performedBy: meData?.impersonator?.loginIds?.[0] ?? 'Support Staff',
        actingAs: loginId ?? userId,
        sub: meData?.user?.userId,
        actSub: meData?.impersonator?.userId,
        ts: new Date(),
      }, ...prev]);

      // REAL: re-fetch identity to update account status badge after deactivate/activate.
      // Sends the impersonation JWT (which still encodes the same sub) to /api/me.
      if (actionId === 'deactivate' || actionId === 'activate') {
        const r2 = await fetch('/api/me', {
          headers: {
            Authorization: `Bearer ${getSessionToken()}`,
            'X-Impersonation-Token': impersonationJwt,
          },
        });
        if (r2.ok) setMeData(await r2.json());
      }
    } catch (err) {
      setActionError(err.message);
    } finally {
      setPendingAction(null);
    }
  }

  // REAL: display name and userId come from the real Descope user object.
  const displayName = targetUser?.name || targetUser?.loginIds?.[0] || 'User';
  const userId      = targetUser?.userId ?? meData?.user?.userId ?? '';

  // SIMULATED: bank data generated deterministically from the real userId.
  // Same userId → same balance, card number, and transactions every time.
  const bankData    = userId ? generateBankData(userId) : null;

  // Currency formatter for SIMULATED balances and amounts.
  const fmt         = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

  // REAL: account disabled status comes from the live management API via /api/me.
  const isDisabled  = meData?.user?.status === 'disabled';

  if (!bankData) {
    return (
      <div className="min-h-screen bg-descope-dark flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-descope-blue" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-descope-dark font-sans flex flex-col">
      <ImpersonationBanner />

      {/* Bank header */}
      <header className="bg-descope-surface border-b border-descope-border px-6 py-3.5 flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-descope-blue to-purple-600 flex items-center justify-center">
              <svg className="w-4 h-4 text-white" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" /><polyline points="9 22 9 12 15 12 15 22" />
              </svg>
            </div>
            <span className="text-[15px] font-bold text-descope-text tracking-tight">Apex Bank</span>
          </div>
          <nav className="hidden md:flex items-center gap-5 text-sm text-descope-muted">
            <span className="text-descope-text font-semibold border-b-2 border-descope-blue pb-0.5">Dashboard</span>
            <span className="hover:text-descope-text transition-colors cursor-default">Transfers</span>
            <span className="hover:text-descope-text transition-colors cursor-default">Payments</span>
            <span className="hover:text-descope-text transition-colors cursor-default">Statements</span>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowPanel((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
              showPanel
                ? 'bg-descope-amber/10 border-descope-amber/30 text-descope-amber'
                : 'bg-descope-dark border-descope-border text-descope-muted hover:border-descope-border-raised hover:text-descope-text'
            }`}
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            Support Tools
          </button>
          <button
            onClick={() => navigate('/user-view')}
            className="text-xs font-semibold text-descope-muted hover:text-descope-text px-3 py-1.5 rounded-lg border border-descope-border hover:border-descope-border-raised transition-all"
          >
            ← Support View
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Main bank content */}
        <main className="flex-1 overflow-y-auto px-6 py-8">
          <div className="max-w-3xl mx-auto space-y-6">
            {/* Welcome */}
            <div>
              <p className="text-xs font-mono text-descope-muted uppercase tracking-widest mb-0.5">
                {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
              </p>
              <h1 className="text-2xl font-bold text-descope-text">
                Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, {displayName.split(' ')[0]}
              </h1>
              {isDisabled && (
                <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 bg-red-900/20 border border-red-800/40 rounded-full text-xs font-semibold text-red-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                  Account Disabled
                </div>
              )}
            </div>

            {/* Accounts grid — SIMULATED: all balance/card data is fake */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Card mockup */}
              <div className="relative rounded-2xl overflow-hidden p-5 bg-gradient-to-br from-[#1c3068] via-[#0f1e48] to-[#09122e] border border-[#2a4080]/40 flex flex-col justify-between min-h-[160px]">
                {/* Dot grid overlay */}
                <div className="absolute inset-0 opacity-[0.06]" style={{
                  backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)',
                  backgroundSize: '16px 16px',
                }} />
                {/* Glow */}
                <div className="absolute -top-12 -right-12 w-40 h-40 bg-descope-blue/20 rounded-full blur-3xl" />

                <div className="relative flex justify-between items-start">
                  <div>
                    <p className="text-[9px] font-mono text-white/40 uppercase tracking-widest">Apex Bank</p>
                    <p className="text-[9px] font-mono text-white/25 mt-0.5">Checking</p>
                  </div>
                  <div className="flex">
                    <div className="w-6 h-6 rounded-full bg-red-500/70" />
                    <div className="w-6 h-6 rounded-full bg-yellow-400/70 -ml-2" />
                  </div>
                </div>

                <div className="relative mt-auto">
                  <p className="text-xs font-mono text-white/30 tracking-[0.2em] mb-3">
                    •••• •••• •••• {bankData.lastFour}
                  </p>
                  <div className="flex justify-between items-end">
                    <div>
                      <p className="text-[8px] text-white/35 uppercase font-mono tracking-wider mb-0.5">Cardholder</p>
                      <p className="text-sm text-white font-bold tracking-wide">{displayName.toUpperCase().slice(0, 20)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[8px] text-white/35 uppercase font-mono tracking-wider mb-0.5">Expires</p>
                      <p className="text-sm text-white font-bold font-mono">{bankData.expMonth}/{bankData.expYear}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Balances */}
              <div className="flex flex-col gap-3">
                <div className="bg-descope-surface rounded-xl border border-descope-border p-4 flex-1">
                  <p className="text-[10px] font-mono text-descope-dim uppercase tracking-widest mb-1">Checking Balance</p>
                  <p className="text-2xl font-bold text-descope-text font-mono">{fmt(bankData.balance)}</p>
                  <p className="text-[10px] text-descope-muted font-mono mt-1">Available · Account ••{bankData.lastFour}</p>
                </div>
                <div className="bg-descope-surface rounded-xl border border-descope-border p-4 flex-1">
                  <p className="text-[10px] font-mono text-descope-dim uppercase tracking-widest mb-1">Savings Balance</p>
                  <p className="text-2xl font-bold text-emerald-400 font-mono">{fmt(bankData.savings)}</p>
                  <p className="text-[10px] text-descope-muted font-mono mt-1">High-yield · 4.75% APY</p>
                </div>
              </div>
            </div>

            {/* Quick actions — SIMULATED: buttons are UI-only, no action is taken */}
            <div className="grid grid-cols-4 gap-3">
              {[
                { label: 'Send Money', icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /> },
                { label: 'Pay Bill',   icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /> },
                { label: 'Deposit',   icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /> },
                { label: 'More',      icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 12h.01M12 12h.01M19 12h.01M6 12a1 1 0 11-2 0 1 1 0 012 0zm7 0a1 1 0 11-2 0 1 1 0 012 0zm7 0a1 1 0 11-2 0 1 1 0 012 0z" /> },
              ].map(({ label, icon }) => (
                <button key={label} className="flex flex-col items-center gap-2 py-4 bg-descope-surface rounded-xl border border-descope-border hover:border-descope-border-raised hover:bg-descope-hover transition-all">
                  <div className="w-9 h-9 rounded-xl bg-descope-blue/10 border border-descope-blue/20 flex items-center justify-center">
                    <svg className="w-4 h-4 text-descope-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">{icon}</svg>
                  </div>
                  <span className="text-[11px] font-semibold text-descope-muted">{label}</span>
                </button>
              ))}
            </div>

            {/* Transaction list — SIMULATED: generated from hash(userId), not a real ledger */}
            <div className="bg-descope-surface rounded-xl border border-descope-border overflow-hidden">
              <div className="px-5 py-4 border-b border-descope-border flex items-center justify-between">
                <h2 className="font-bold text-descope-text text-sm">Recent Transactions</h2>
                <span className="text-[10px] font-mono text-descope-dim uppercase tracking-widest">Last 30 days</span>
              </div>
              <div className="divide-y divide-descope-border">
                {bankData.transactions.map((txn) => (
                  <div key={txn.id} className="flex items-center gap-4 px-5 py-4 hover:bg-descope-hover transition-colors">
                    <div className={`w-9 h-9 rounded-xl border flex items-center justify-center flex-shrink-0 ${CAT_STYLE[txn.icon]}`}>
                      <CatIcon icon={txn.icon} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-descope-text truncate">{txn.merchant}</p>
                      <p className="text-[11px] text-descope-muted font-mono">
                        {txn.category} · {txn.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </p>
                    </div>
                    <p className={`text-sm font-bold font-mono flex-shrink-0 ${txn.credit ? 'text-emerald-400' : 'text-descope-text'}`}>
                      {txn.credit ? '+' : '−'}{fmt(txn.amount)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </main>

        {/* Support Tools side panel — toggled by the "Support Tools" button in the header */}
        {showPanel && (
          <aside className="w-80 flex-shrink-0 border-l border-descope-border bg-descope-surface overflow-y-auto">
            <div className="p-4 space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold text-descope-dim uppercase tracking-widest font-mono">Support Tools</p>
                <button onClick={() => setShowPanel(false)} className="text-descope-dim hover:text-descope-text transition-colors">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {/* REAL: Session context — both identities resolved from the impersonation JWT via /api/me.
                  "Staff" = impersonator (from act.sub resolved to a loginId).
                  "Acting as" = impersonated user (from sub resolved to a loginId). */}
              <div className="bg-descope-dark rounded-lg border border-descope-border p-3 space-y-1.5 text-xs font-mono">
                <div className="flex gap-2 items-start">
                  <span className="text-descope-dim w-14 flex-shrink-0 pt-px">Staff</span>
                  <span className="text-descope-amber break-all">{meData?.impersonator?.loginIds?.[0] ?? '—'}</span>
                </div>
                <div className="flex gap-2 items-start">
                  <span className="text-descope-dim w-14 flex-shrink-0 pt-px">Acting as</span>
                  <span className="text-descope-blue break-all">{meData?.user?.loginIds?.[0] ?? displayName}</span>
                </div>
              </div>

              {meError && (
                <div className="bg-red-900/20 border border-red-800/40 rounded-lg px-3 py-2 text-red-400 text-xs font-mono">
                  {meError}
                </div>
              )}

              {/* REAL: Management actions — each calls a live Descope management API endpoint.
                  Authorization uses the staff member's session JWT (getSessionToken()),
                  not the impersonation JWT. */}
              <div>
                <p className="text-[10px] font-bold text-descope-dim uppercase tracking-widest mb-2 font-mono">Actions</p>
                {actionError && (
                  <div className="mb-2 bg-red-900/20 border border-red-800/40 rounded-lg px-3 py-2 text-red-400 text-xs font-mono">
                    {actionError}
                  </div>
                )}
                <div className="space-y-1.5">
                  {(() => {
                    const id = isDisabled ? 'activate' : 'deactivate';
                    return (
                      <SidePanelAction
                        label={isDisabled ? 'Activate Account' : 'Deactivate Account'}
                        pending={pendingAction === id}
                        danger={!isDisabled}
                        onClick={() => runAction(id)}
                      />
                    );
                  })()}
                  <SidePanelAction label="Log Out All Sessions"  pending={pendingAction === 'logout'}          onClick={() => runAction('logout')} />
                  <SidePanelAction label="Expire Password"       pending={pendingAction === 'expire_password'} onClick={() => runAction('expire_password')} />
                </div>
              </div>

              {/* REAL: Audit log — client-side only in this demo.
                  In production this should be written server-side to a durable store.
                  Each entry captures the real sub (impersonated userId) and
                  act.sub (impersonator userId) from the impersonation JWT. */}
              {actionLog.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold text-descope-dim uppercase tracking-widest mb-2 font-mono">
                    Audit Log · {actionLog.length}
                  </p>
                  <div className="space-y-2">
                    {actionLog.map((e) => (
                      <div key={e.id} className="bg-descope-dark rounded-lg border border-descope-border p-3">
                        <div className="flex items-center justify-between mb-1.5">
                          <p className="text-xs font-bold text-descope-text">{e.action}</p>
                          <p className="text-[10px] font-mono text-descope-dim">{e.ts.toLocaleTimeString()}</p>
                        </div>
                        <p className="text-[11px] font-mono text-descope-amber truncate">{e.performedBy}</p>
                        <p className="text-[11px] font-mono text-descope-blue truncate">→ {e.actingAs}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* REAL: JWT Inspector — decodes and displays the actual impersonation JWT.
                  Shows the raw sub, act.sub, drn, iat, exp claims from the JWT,
                  plus the resolved human-readable names from /api/me (meData). */}
              <JwtInspector jwt={impersonationJwt} meData={meData} />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
