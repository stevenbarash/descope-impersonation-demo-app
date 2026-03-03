/**
 * frontend/src/App.jsx — Application root: routing and provider setup
 *
 * This file wires together the two main concerns of the app:
 *
 *   1. Authentication (Descope AuthProvider, configured in main.jsx)
 *      Manages the support staff member's own session JWT.  All routes below
 *      are inside the AuthProvider so they can call useSession(), useUser(),
 *      and getSessionToken() anywhere in the tree.
 *
 *   2. Impersonation state (ImpersonationProvider, defined here)
 *      A custom React context that stores the impersonation JWT and the
 *      target user object.  It wraps the entire Routes tree so that any page
 *      can read or modify the impersonation state without prop-drilling.
 *
 * Route structure:
 *   /login       — public; Descope login widget
 *   /unauthorized — public; shown when the staff member lacks Impersonate permission
 *   /            — protected; SupportPortal — user list and impersonation trigger
 *   /user-view   — protected; UserView — profile + actions for the impersonated user
 *   /bank        — protected; BankApp — simulated customer bank app during impersonation
 *   *            — catch-all; redirects to "/"
 *
 * ProtectedRoute:
 *   Wraps any route that requires the staff member to be logged in.
 *   During the initial session hydration, a spinner is shown to prevent a
 *   premature login redirect before the SDK has confirmed the session.
 *   Once loading is complete, unauthenticated users are sent to /login.
 *   During mid-session token refreshes (e.g. after step-up authentication),
 *   children remain mounted so that in-flight async operations (like
 *   startImpersonation) are not interrupted.
 *
 * Note on the impersonation session and routing:
 *   The impersonation JWT lives in ImpersonationProvider state, not in the URL
 *   or browser storage.  If the page is refreshed while on /user-view or /bank,
 *   the JWT is lost and those pages redirect back to "/" via their own guard
 *   useEffects.  This is intentional for the demo; a production system might
 *   persist the JWT in sessionStorage.
 */

import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useSession } from '@descope/react-sdk';
import { ImpersonationProvider } from './context/ImpersonationContext.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SupportPortal from './pages/SupportPortal.jsx';
import UserView from './pages/UserView.jsx';
import BankApp from './pages/BankApp.jsx';
import Unauthorized from './pages/Unauthorized.jsx';
import ConsentPage from './pages/ConsentPage.jsx';

/**
 * ProtectedRoute — HOC that enforces staff authentication before rendering children.
 *
 * Uses useSession() from the Descope React SDK:
 *   - isSessionLoading: true while the SDK is restoring the session from storage.
 *   - isAuthenticated: true once a valid session JWT is available.
 *
 * We wait for loading to complete before redirecting to avoid incorrectly
 * sending an authenticated user to the login page on first render.
 */
function ProtectedRoute({ children }) {
  const { isAuthenticated, isSessionLoading } = useSession();
  // Show spinner only on the initial load when we haven't yet confirmed whether
  // the user is authenticated. Once authenticated, keep children mounted even
  // during a session refresh (e.g. after step-up MFA updates the session token)
  // so in-flight async operations like startImpersonation are not cancelled.
  if (isSessionLoading && !isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-descope-blue" />
      </div>
    );
  }
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      {/*
        ImpersonationProvider wraps all routes so that impersonation state
        (the JWT and target user) is accessible from SupportPortal, UserView,
        BankApp, and ImpersonationBanner without prop-drilling.
      */}
      <ImpersonationProvider>
        <Routes>
          {/* Public routes — accessible without a Descope session */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/unauthorized" element={<Unauthorized />} />
          {/* Public consent page — target users visit this to grant impersonation consent */}
          <Route path="/consent" element={<ConsentPage />} />

          {/* Protected routes — require isAuthenticated from Descope AuthProvider */}

          {/* Home: list all users and start impersonation */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <SupportPortal />
              </ProtectedRoute>
            }
          />

          {/* User view: profile + support actions for the impersonated user.
              Redirects to "/" if impersonationJwt is null (no active session). */}
          <Route
            path="/user-view"
            element={
              <ProtectedRoute>
                <UserView />
              </ProtectedRoute>
            }
          />

          {/* Bank app: simulated customer app viewed as the impersonated user.
              Redirects to "/" if impersonationJwt is null. */}
          <Route
            path="/bank"
            element={
              <ProtectedRoute>
                <BankApp />
              </ProtectedRoute>
            }
          />

          {/* Catch-all: redirect unknown paths to the portal home */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ImpersonationProvider>
    </BrowserRouter>
  );
}
