/** Reviewable immutable reasons and stable retry keys for access actions. Codex, 2026-10-08. */
import { useState, type FormEvent } from 'react';
import { adminApi } from '@/lib/api';
import { adminTransitionSchema, type BusinessAccessStatus } from '@hospitalityos/contracts/admin-transitions';
import type { ClientOrganization } from '@/lib/clients';

export type AccessAction = 'approve' | 'restore' | 'suspend' | 'reject';
export default function BusinessAccessDialog({ client, action, close, saved }: {
    client: ClientOrganization; action: AccessAction; close: () => void; saved: () => void;
}) {
    const [reason, setReason] = useState('');
    const [submission, setSubmission] = useState<{ key: string; expectedStatus: BusinessAccessStatus; reason: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    async function submit(event: FormEvent) {
        event.preventDefault(); setError('');
        const result = adminTransitionSchema.safeParse(submission ?? { key: crypto.randomUUID(), expectedStatus: client.approval_status, reason });
        if (!result.success) { setError('Enter a reason of 10–500 characters and refresh if the business status changed.'); return; }
        setSubmission(result.data); setBusy(true);
        try { await adminApi.transition(client.id, action, result.data); saved(); }
        catch (failure) { setError(failure instanceof Error ? failure.message : 'Outcome unavailable. Retry this request.'); }
        finally { setBusy(false); }
    }
    return <section className="admin-panel" role="region" aria-label="Review business access action">
        <h2>{action === 'approve' ? 'Approve business' : action === 'restore' ? 'Restore business access' : action === 'reject' ? 'Reject application' : 'Suspend business access'}: {client.name}</h2>
        <p>Current status: {client.approval_status}. This changes business eligibility only. It never records payment, extends a subscription or grants a new trial.</p>
        {action === 'suspend' && <p>Suspension blocks operational access immediately. Review existing obligations and follow the incident procedure; it does not cancel or refund them.</p>}
        {action === 'reject' && <p>This rejects an application, not an active customer's service. The customer can still access account settings; any later restoration requires a new reviewed, audited action.</p>}
        <form className="admin-login-form" onSubmit={event => void submit(event)}><label>Reason (do not include passwords, payment secrets or private member data)
            <textarea required minLength={10} maxLength={500} value={reason} disabled={busy || !!submission} onChange={event => setReason(event.target.value)}/></label>
            {error && <p role="alert" className="admin-alert">{error}</p>}
            {submission && <p className="admin-muted">The submitted reason and request key stay fixed for retries. An uncertain outcome is not a failed change.</p>}
            <div className="admin-actions"><button className="admin-primary" disabled={busy}>{busy ? 'Saving…' : submission ? 'Retry original request' : 'Confirm action'}</button>
                <button type="button" disabled={busy} onClick={close}>Close and refresh directory</button></div>
        </form>
    </section>;
}
