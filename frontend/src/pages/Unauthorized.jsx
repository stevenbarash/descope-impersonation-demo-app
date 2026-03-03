import { useDescope } from '@descope/react-sdk';
import { useNavigate } from 'react-router-dom';

export default function Unauthorized() {
  const { logout } = useDescope();
  const navigate = useNavigate();

  async function handleSignOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-descope-dark flex items-center justify-center p-4 font-sans">
      <div className="text-center max-w-md">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-red-900/20 border border-red-800/40 mb-6">
          <svg className="w-8 h-8 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-descope-text mb-2">Access Denied</h1>
        <p className="text-descope-muted mb-2 text-sm">
          Your account does not have the{' '}
          <code className="bg-descope-surface border border-descope-border-raised px-1.5 py-0.5 rounded text-xs font-mono text-descope-blue">Impersonate</code>
          {' '}permission required to access the Support Portal.
        </p>
        <p className="text-descope-dim text-xs mb-8 font-mono">
          Contact your administrator to request access.
        </p>
        <button
          onClick={handleSignOut}
          className="px-6 py-2.5 bg-descope-surface border border-descope-border hover:border-descope-border-raised text-descope-text rounded-xl text-sm font-semibold hover:bg-descope-hover transition-all"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
