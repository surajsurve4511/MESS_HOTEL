/** Safe API mapping for atomic verified-owner onboarding failures. Codex, 2026-10-08. */

const FAILURES = {
    VERIFIED_IDENTITY_REQUIRED: [403, 'Confirm your email before setting up a business.'],
    INVITATION_REQUIRED: [403, 'Accept the staff invitation before opening a workspace.'],
    BUSINESS_SETUP_REQUIRED: [409, 'Complete valid business signup details before opening your workspace.'],
    BUSINESS_TAG_TAKEN: [409, 'This business ID is already registered. Contact support if it belongs to you.'],
    WORKSPACE_REPAIR_REQUIRED: [409, 'Your previous business setup needs operator review. No new business was created.'],
    MEMBERSHIP_ALREADY_ATTACHED: [409, 'This account already belongs to a business. You cannot create or move it to another business.'],
    DIRECTORY_IDENTITY_CONFLICT: [409, 'An existing directory record uses this email. Contact the operator to reconcile it; no account was merged or moved.'],
};

/** Classify only known database errors, never expose SQL, credentials or internal diagnostics. */
export function bootstrapFailure(error) {
    const code = Object.keys(FAILURES).find(code => error?.message === code);
    const [status, message] = code ? FAILURES[code] : [503, 'Business setup is temporarily unavailable. Retry with the same account.'];
    return { status, body: { error: message, code: code ?? 'BOOTSTRAP_UNAVAILABLE' } };
}
