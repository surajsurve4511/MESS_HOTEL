/** Shared account creation with honest product scope and email confirmation. Codex, 2026-10-08. */
import { useState, type FormEvent } from 'react';
import supabase from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { initialSignupProduct, registerOwner, type RegistrationInput } from './registrationClient';
import '@/features/products/platform.css';

/** No demo account, default password, automatic approval or fake testimonial. */
export default function AccountRegistrationPage() {
    const [input, setInput] = useState<RegistrationInput>(() => ({ name:'',email:'',password:'',confirmation:'',
        product:initialSignupProduct(typeof window === 'undefined' ? '' : window.location.search) }));
    const [busy, setBusy] = useState(false);
    const [created, setCreated] = useState(false);
    const [message, setMessage] = useState('');
    async function submit(event: FormEvent) {
        event.preventDefault(); setBusy(true); setMessage('');
        try {
            await registerOwner(supabase.auth, input, window.location.origin, () => useAuthStore.getState().logout());
            setCreated(true); setInput(current => ({ ...current, password:'',confirmation:'' }));
        } catch (error: unknown) { setMessage(error instanceof Error ? error.message : 'Account creation is unavailable. Please retry.'); }
        finally { setBusy(false); }
    }
    async function resend() {
        setBusy(true); setMessage('');
        try {
            const { error } = await supabase.auth.resend({ type:'signup',email:input.email.trim(),options:{emailRedirectTo:new URL('/login',window.location.origin).href} });
            if (error) throw error;
            setMessage('If confirmation is pending, check your inbox for a fresh link.');
        } catch { setMessage('Could not request another email right now. Please wait and retry.'); }
        finally { setBusy(false); }
    }
    return <main className="hos-platform"><div className="hos-content"><section className="hos-panel hos-account">
        <a href="/products">HospitalityOS · Three products, one account</a><h1>Create your account</h1>
        {created ? <div className="hos-stack"><p role="status">Check your email to confirm your account, then sign in and complete your business setup.</p>
            <a className="hos-button" href="/login">Continue to sign in</a><button className="hos-button hos-secondary" disabled={busy} onClick={() => void resend()}>{busy ? 'Requesting…' : 'Resend confirmation email'}</button>
        </div> : <form className="hos-stack" onSubmit={submit}><fieldset className="hos-setup-fields" disabled={busy}>
            <label>Your name<input required autoComplete="name" maxLength={100} value={input.name} onChange={event => setInput({ ...input, name:event.target.value })} /></label>
            <label>Email<input required type="email" autoComplete="email" maxLength={254} value={input.email} onChange={event => setInput({ ...input, email:event.target.value })} /></label>
            <label>Initial product<select value={input.product} onChange={event => setInput({ ...input, product:event.target.value as RegistrationInput['product'] })}>
                <option value="mess">MessMaster · fixed-period pilot</option><option value="restaurant">DineMaster · preview</option><option value="room_service">StayServe · preview</option>
            </select></label>
            <label>Password<input required type="password" autoComplete="new-password" minLength={12} maxLength={128} value={input.password} onChange={event => setInput({ ...input, password:event.target.value })} /></label>
            <label>Confirm password<input required type="password" autoComplete="new-password" minLength={12} maxLength={128} value={input.confirmation} onChange={event => setInput({ ...input, confirmation:event.target.value })} /></label>
            <button className="hos-button" type="submit">{busy ? 'Creating account…' : 'Create account'}</button>
        </fieldset></form>}
        {message && <p role="status" className="hos-alert">{message}</p>}
        <p className="hos-muted">Email confirmation, business approval and product activation are separate steps. Restaurant and room-service operational sales remain previews.</p>
        <p>Already registered? <a href="/login">Sign in</a>. Invited by an owner? <a href="/join">Use your staff invitation</a>.</p>
    </section></div></main>;
}
