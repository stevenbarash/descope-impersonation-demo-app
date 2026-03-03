/**
 * frontend/src/components/StepUpModal.jsx — Staff re-authentication modal
 *
 * Wraps the Descope "step-up" flow in a modal overlay. The staff member
 * must re-authenticate before impersonation proceeds. We use step-up
 * (not the "impersonate" flow) so the session stays as the staff member; if we
 * used an impersonate flow that switched the session to the target user,
 * getSessionToken() would then return the target user's token (no Impersonate
 * permission) and POST /api/impersonate would return 403.
 *
 * Props:
 *   isOpen      — whether the modal is visible
 *   targetUser  — the user being impersonated (for display only)
 *   onConfirm   — called after successful step-up; caller then invokes startImpersonation
 *   onClose     — called when the modal is dismissed without confirming
 *
 * NOTE: This component is not currently wired up in the demo. To enable it,
 * import it in SupportPortal.jsx and use it to gate the impersonation action on
 * the step-up flow completing (see onConfirm prop). A "step-up" flow must be
 * configured in your Descope project first.
 */

import { Descope } from '@descope/react-sdk';

export default function StepUpModal({ isOpen, targetUser, onConfirm, onClose }) {
  if (!isOpen) return null;

  const targetName = targetUser?.name || targetUser?.loginIds?.[0] || 'this user';

  return (
    /* Backdrop — clicking it closes the modal */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="step-up-modal-title"
    >
      {/* Card — stop click propagation so clicking inside doesn't close */}
      <div
        className="w-full max-w-md bg-descope-surface rounded-2xl border border-descope-border shadow-2xl shadow-black/60 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-descope-border">
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-descope-blue/10 border border-descope-blue/20 flex items-center justify-center">
                <svg className="w-3.5 h-3.5 text-descope-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                </svg>
              </div>
              <h2 id="step-up-modal-title" className="text-[15px] font-bold text-descope-text">Confirm Your Identity</h2>
            </div>
            <button
              onClick={onClose}
              aria-label="Close"
              className="text-descope-dim hover:text-descope-text transition-colors p-1 rounded-lg hover:bg-descope-hover"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <p className="text-sm text-descope-muted">
            Re-authenticate to impersonate{' '}
            <span className="text-descope-text font-semibold">{targetName}</span>
          </p>
        </div>

        {/* Flow */}
        <div className="p-6">
          <Descope
            flowId="step-up"
            onSuccess={() => onConfirm()}
            onError={(e) => console.error('Step-up flow error:', e)}
          />
        </div>
      </div>
    </div>
  );
}
