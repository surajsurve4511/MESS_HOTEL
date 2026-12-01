/** Shared business eligibility messaging; payment/product periods stay independent. Codex, 2026-10-08. */
const views = {
    active: { code: 'BUSINESS_ACTIVE', title: 'Business approved', message: 'Choose available products in your workspace. Approval alone does not start a trial or record payment.', operational: true, setup: true },
    pending: { code: 'BUSINESS_PENDING_APPROVAL', title: 'Application received', message: 'Your business application awaits platform review. Email confirmation alone does not approve the business.', operational: false, setup: true },
    pending_approval: { code: 'BUSINESS_PENDING_APPROVAL', title: 'Application awaiting review', message: 'The platform operator must review this business application before operational access is available.', operational: false, setup: false },
    suspended: { code: 'BUSINESS_SUSPENDED', title: 'Business access suspended', message: 'Contact the platform operator to review the suspension. Existing payment and service history is retained; suspension does not cancel or refund obligations.', operational: false, setup: false },
    rejected: { code: 'BUSINESS_REJECTED', title: 'Business application not approved', message: 'Contact the platform operator for review and quote your business ID. Creating another account does not replace that review.', operational: false, setup: false },
};
const unknown = { code: 'BUSINESS_STATUS_UNAVAILABLE', title: 'Business status unavailable', message: 'Business eligibility could not be verified. Refresh your status or contact the platform operator; operations remain unavailable.', operational: false, setup: false };

/** Unknown/missing values fail closed rather than appearing approved or awaiting review. */
export function businessAccessView(status) {
    return typeof status === 'string' && Object.hasOwn(views, status) ? { ...views[status] } : { ...unknown };
}
