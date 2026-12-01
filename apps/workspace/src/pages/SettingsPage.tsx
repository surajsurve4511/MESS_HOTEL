/** Working profile/password settings and truthful business details. Codex, 2026-10-08. */
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { authApi } from '@/lib/api';
import supabase from '@/lib/supabase';
import type { Organization } from '@/types/database';
import type { BusinessSetupResult } from '@hospitalityos/contracts/business-setup';
import '@/features/products/platform.css';

/** Owner-only settings requests are discarded when their business component unmounts. */
function OrganizationDetails({ organization, owner }: { organization: Organization; owner: boolean }) {
    const [settings, setSettings] = useState<BusinessSetupResult['settings'] | null>(null);
    const [loading, setLoading] = useState(owner);
    const [error, setError] = useState('');
    useEffect(() => {
        let active = true;
        if (owner) void authApi.businessSetup().then(result => {
            if (!active) return;
            if (result.organizationId !== organization.id) throw new Error('Business context changed. Reload your workspace.');
            setSettings(result.settings);
        }).catch((failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : 'Business setup could not be loaded.'); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [organization.id, owner]);
    return <section className="hos-panel"><h2>Business details</h2><dl className="hos-stack">
        <div><dt>Name</dt><dd>{organization.name}</dd></div><div><dt>Business ID</dt><dd>{organization.business_tag || 'Not recorded'}</dd></div>
        <div><dt>Approval</dt><dd>{organization.approval_status || 'Unavailable'}</dd></div>
        {owner && settings && !error && <><div><dt>Billing contact</dt><dd>{settings.billingEmail}</dd></div><div><dt>Business timezone</dt><dd>{settings.timezone}</dd></div></>}
    </dl>{loading && <p role="status">Loading billing setup…</p>}{error && <p role="alert" className="hos-alert">{error}</p>}
        {owner && !loading && !error && !settings && <p>Billing contact and business timezone have not been recorded. <a href="/setup-business">Complete billing setup</a>.</p>}
        <p className="hos-muted">Business details are read-only here. Configure each location in Locations; product activation is separate from approval.</p>
    </section>;
}

/** Supabase password change requiring the current password and consistent bounds. */
function PasswordSettings() {
    const [currentPassword, setCurrentPassword] = useState('');
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    async function submit(event: FormEvent) {
        event.preventDefault(); setMessage('');
        if (password !== confirmation || password.length < 12) { setMessage('Use matching passwords of at least 12 characters.'); return; }
        setBusy(true);
        try {
            await authApi.changePassword({ currentPassword, newPassword: password });
            setCurrentPassword(''); setPassword(''); setConfirmation(''); setMessage('Password changed successfully.');
        } catch (error: unknown) { setMessage(error instanceof Error ? error.message : 'Password change is unavailable. Please retry.'); }
        finally { setBusy(false); }
    }
    return <section className="hos-panel"><h2>Change password</h2><form className="hos-stack" onSubmit={submit}>
        <label>Current password<input required type="password" autoComplete="current-password" maxLength={128} value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} /></label>
        <label>New password<input required type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} /></label>
        <label>Confirm new password<input required type="password" autoComplete="new-password" minLength={12} maxLength={128} value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
        <button className="hos-button" disabled={busy || !currentPassword || password.length < 12 || password !== confirmation}>{busy ? 'Changing password…' : 'Change password'}</button>
    </form>{message && <p role="status" className="hos-alert">{message}</p>}<p className="hos-muted">Forgot your current password? <a href="/forgot-password">Request a recovery email</a>.</p></section>;
}

/** Persisted profile actions; no placeholder save, role or notification controls. */
export default function SettingsPage() {
    const { user, profile, organization, setProfile, logout } = useAuthStore();
    const [name, setName] = useState(profile?.name ?? '');
    const [phone, setPhone] = useState(profile?.phone ?? '');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    async function saveProfile(event: FormEvent) {
        event.preventDefault(); setBusy(true); setMessage('');
        try {
            const result = await authApi.updateProfile({ name: name.trim(), phone: phone.trim() });
            if (useAuthStore.getState().user?.id !== result.profile.id) throw new Error('Your account changed. Reload your workspace.');
            setProfile(result.profile); setMessage('Profile saved.');
        }
        catch (error: unknown) { setMessage(error instanceof Error ? error.message : 'Profile could not be saved.'); }
        finally { setBusy(false); }
    }
    async function signOut() {
        setBusy(true); setMessage('');
        try { const { error } = await supabase.auth.signOut(); if (error) throw error; logout(); window.location.assign('/login'); }
        catch { setMessage('Could not sign out. Please retry.'); }
        finally { setBusy(false); }
    }
    return <main className="hos-platform"><div className="hos-content"><h1>Account settings</h1><p>Manage your verified account and business access.</p>
        <section className="hos-panel"><h2>Your profile</h2><p className="hos-muted">Signed in as {user?.email || 'your verified account'}</p>
            <form className="hos-stack" onSubmit={saveProfile}><label>Name<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} /></label>
                <label>Contact phone (optional)<input type="tel" maxLength={20} value={phone} onChange={event => setPhone(event.target.value)} /></label>
                <button className="hos-button" disabled={busy || !name.trim()}>{busy ? 'Please wait…' : 'Save profile'}</button></form>
            {message && <p role="status" className="hos-alert">{message}</p>}</section>
        <PasswordSettings />
        {organization && <OrganizationDetails key={organization.id + ':' + user?.id} organization={organization} owner={organization.owner_id === user?.id} />}
        <section className="hos-panel"><h2>Team and access</h2><p>Invite staff and manage access through <Link to="/team">Team</Link>. Location and action permissions are checked by the server.</p>
            <p>For closure or a privacy request, contact the platform operator. Existing business and financial obligations must be resolved before deletion.</p>
            <button className="hos-button hos-secondary" disabled={busy} onClick={() => void signOut()}>Sign out</button></section>
    </div></main>;
}
