/** Recover incomplete confirmed-owner signup without creating another account. Codex, 2026-10-08. */
import { useEffect, useState, type FormEvent } from 'react';
import supabase from '@/lib/supabase';
import { authApi, setToken } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { setupDraft, submitBusinessSetup } from './businessSetupClient';
import type { BusinessSetupInput } from '@hospitalityos/contracts/business-setup';
import '@/features/products/platform.css';
import { businessAccessView } from '@hospitalityos/contracts/business-access';

/** Bounded business fields; no role, approval, price or organization-ID input. */
function SetupFields({ value, change }: { value: BusinessSetupInput; change: (value: BusinessSetupInput) => void }) {
    const fields: { key: keyof BusinessSetupInput; label: string; limit: number; type?: string; optional?: boolean }[] = [
        { key: 'name', label: 'Your name', limit: 100 }, { key: 'businessName', label: 'Business name', limit: 160 },
        { key: 'businessTag', label: 'Unique business ID', limit: 40 }, { key: 'phone', label: 'Contact phone (optional)', limit: 20, optional: true },
        { key: 'billingEmail', label: 'Billing contact email', limit: 254, type: 'email' },
    ];
    return <>{fields.map(field => <label key={field.key}>{field.label}<input type={field.type ?? 'text'} required={!field.optional}
        maxLength={field.limit} value={value[field.key]} onChange={event => change({ ...value, [field.key]: event.target.value })} /></label>)}</>;
}

/** Verified identity and recoverable transaction state for the one-time setup form. */
export default function BusinessSetupPage() {
    const [draft, setDraft] = useState<BusinessSetupInput>(() => setupDraft({ id: '' }));
    const [identityId, setIdentityId] = useState('');
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    useEffect(() => {
        let active = true;
        void supabase.auth.getUser().then(({ data, error }) => {
            if (!active) return;
            if (error || !data.user?.email_confirmed_at) throw new Error('Confirm your email and sign in before completing setup.');
            setIdentityId(data.user.id); setDraft(setupDraft(data.user));
        }).catch(() => { if (active) setMessage('Confirm your email and sign in before completing setup.'); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, []);
    async function submit(event: FormEvent) {
        event.preventDefault(); setBusy(true); setMessage('');
        try {
            const workspace = await submitBusinessSetup(supabase.auth, authApi, draft, identityId, setToken);
            useAuthStore.getState().setAuth(workspace);
            window.location.assign(businessAccessView(workspace.organization.approval_status).operational ? '/platform' : '/pending-approval');
        } catch (error: unknown) { setMessage(error instanceof Error ? error.message : 'Setup is unavailable. Retry with this account.'); }
        finally { setBusy(false); }
    }
    return <main className="hos-platform"><div className="hos-content"><section className="hos-panel hos-account">
        <a href="/products">HospitalityOS</a><h1>Complete your business setup</h1>
        <p>Use your confirmed account to finish setup or correct a business ID that was already taken. Location setup follows in your workspace.</p>
        {loading && <p role="status">Verifying your account…</p>}
        {identityId && <form className="hos-stack" onSubmit={submit}><fieldset className="hos-setup-fields" disabled={busy}>
            <SetupFields value={draft} change={setDraft} />
            <label>Initial product<select value={draft.product} onChange={event => setDraft({ ...draft, product: event.target.value as BusinessSetupInput['product'] })}>
                <option value="mess">MessMaster · fixed-period pilot</option><option value="restaurant">DineMaster · preview</option><option value="room_service">StayServe · preview</option>
            </select></label>
            <label>Business timezone<select value={draft.timezone} onChange={event => setDraft({ ...draft, timezone: event.target.value as BusinessSetupInput['timezone'] })}>
                <option value="Asia/Kolkata">India · Asia/Kolkata</option><option value="UTC">UTC</option>
            </select></label>
            <p className="hos-muted">Business ID: 3–40 lowercase letters, numbers and hyphens; begin and end with a letter or number.</p>
            <button className="hos-button" type="submit">{busy ? 'Saving…' : 'Save business setup'}</button>
        </fieldset></form>}
        {message && <p role="alert" className="hos-alert">{message}</p>}
        <p className="hos-muted">A retry keeps one business. Approval and product activation are separate steps.</p>
        <div className="hos-controls"><a href="/login">Back to sign in</a><a href="/join">Accept a staff invitation</a></div>
    </section></div></main>;
}
