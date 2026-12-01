/** Recent privileged verification with no persistent QR/code/secret storage. Codex, 2026-10-08. */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { adminApi, AdminApiError } from '@/lib/api';
import { enrollAuthenticator, existingAuthenticator, verifyAuthenticator, type AuthenticatorSetup } from '@/lib/mfa';
import supabase from '@/lib/supabase';
import '../styles/admin.css';

export default function AdminSecurityGate({ children, actorId }: { children: ReactNode; actorId: string }) {
    const [expiresAt, setExpiresAt] = useState<number | null>(null);
    const [factorId, setFactorId] = useState<string | null>(null);
    const [setup, setSetup] = useState<AuthenticatorSetup | null>(null);
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState('');
    const generation = useRef(0);
    const invalidate = useCallback(() => { ++generation.current; }, []);
    const refresh = useCallback(async () => {
        const run = ++generation.current; setBusy(true); setError('');
        try {
            const status = await adminApi.securityStatus();
            const expiry = Date.parse(status.expiresAt);
            if (!Number.isFinite(expiry) || expiry <= Date.now()) throw new Error('Security verification has expired. Retry the security check.');
            if (run === generation.current) { setExpiresAt(expiry); setSetup(null); setCode(''); }
        } catch (failure) {
            if (run !== generation.current) return;
            setExpiresAt(null);
            if (failure instanceof AdminApiError && failure.code === 'RECENT_MFA_REQUIRED') {
                try { const factor = await existingAuthenticator(actorId); if (run === generation.current) setFactorId(factor); }
                catch (reason) { if (run === generation.current) setError(message(reason)); }
            } else setError(message(failure));
        } finally { if (run === generation.current) setBusy(false); }
    }, [actorId]);
    useEffect(() => {
        let live = true; queueMicrotask(() => { if (live) void refresh(); });
        return () => { live = false; invalidate(); };
    }, [refresh, invalidate]);
    useEffect(() => {
        if (!expiresAt) return;
        const timer = window.setTimeout(() => { setExpiresAt(null); setCode(''); void refresh(); }, Math.max(0, expiresAt - Date.now()));
        return () => window.clearTimeout(timer);
    }, [expiresAt, refresh]);
    async function enroll() {
        const run = generation.current; setBusy(true); setError('');
        try { const next = await enrollAuthenticator(actorId); if (run === generation.current) { setSetup(next); setFactorId(next.id); } }
        catch (failure) { if (run === generation.current) setError(message(failure)); }
        finally { if (run === generation.current) setBusy(false); }
    }
    async function verify(event: FormEvent) {
        event.preventDefault(); if (!factorId) return;
        const run = generation.current; setBusy(true); setError('');
        try { await verifyAuthenticator(actorId, factorId, code); if (run === generation.current) { setCode(''); await refresh(); } }
        catch (failure) { if (run === generation.current) setError(message(failure)); }
        finally { if (run === generation.current) setBusy(false); }
    }
    if (expiresAt) return children;
    return <main className="admin-shell admin-login"><section className="admin-panel admin-login-card">
        <p className="admin-muted">HOSPITALITYOS · PLATFORM SECURITY</p><h1>Verify sensitive access</h1>
        <p>Client details and administrative actions require a recent authenticator code. Verification lasts up to 60 minutes, as configured by your operator; the server checks every request.</p>
        {busy && <p role="status">Checking security…</p>}{error && <p role="alert" className="admin-alert">{error}</p>}
        {setup && <div className="admin-mfa-setup"><p>Scan in your authenticator app, or enter this setup key privately.</p>
            <img alt="Authenticator enrollment QR code" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(setup.qrCode)}`}/>
            <code>{setup.secret}</code><p className="admin-muted">Do not share this key, save it in chat or include it in screenshots.</p></div>}
        {factorId ? <form className="admin-login-form" onSubmit={event => void verify(event)}>
            <label>Authenticator code<input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} value={code} onChange={event => setCode(event.target.value)} disabled={busy}/></label>
            <button className="admin-primary" disabled={busy}>Verify and continue</button>
        </form> : <button className="admin-primary" disabled={busy} onClick={() => void enroll()}>Set up authenticator</button>}
        <div className="admin-actions"><button disabled={busy} onClick={() => void refresh()}>Retry security check</button>
            <button disabled={busy} onClick={() => void supabase.auth.signOut().then(({ error: failure }) => { if (failure) setError('Could not sign out. Please retry.'); })}>Sign out</button></div>
        <p className="admin-muted">Lost authenticator access requires an independently reviewed account recovery. There is no shared-password or MFA-bypass login.</p>
    </section></main>;
}
function message(error: unknown): string { return error instanceof Error ? error.message : 'Security verification unavailable. Please retry.'; }
