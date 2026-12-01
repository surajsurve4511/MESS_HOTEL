/** Identity-bound workspace restore and race cancellation; no browser/network side effects on import. Codex, 2026-10-08. */
import type { SetupAuthClient } from './businessSetupClient';
export interface WorkspaceSession { access_token: string; user: { id: string } }
export interface SessionHooks<T> {
    currentActor(): string | null; clear(): void; loading(value: boolean): void; failure(error: unknown): void;
    saveToken(token: string): void; load(): Promise<T>; adopt(value: T): void;
}

/** Verify both initial and latest identity before adopting a context response. */
export async function loadVerifiedWorkspace<T extends { user: { id: string } }>(
    auth: SetupAuthClient, session: WorkspaceSession, hooks: Pick<SessionHooks<T>, 'saveToken' | 'load'>,
    current: () => boolean = () => true,
): Promise<T | null> {
    const initial = await auth.getUser(session.access_token);
    if (!current()) return null;
    if (initial.error || initial.data.user?.id !== session.user.id || !initial.data.user.email_confirmed_at) throw new Error('Account identity could not be verified. Confirm your email and sign in again.');
    hooks.saveToken(session.access_token);
    const workspace = await hooks.load();
    if (!current()) return null;
    if (workspace.user?.id !== session.user.id) throw new Error('Workspace identity could not be verified. Sign in again.');
    const latest = await auth.getUser();
    if (!current()) return null;
    if (latest.error || latest.data.user?.id !== session.user.id || !latest.data.user.email_confirmed_at) throw new Error('Your account changed while loading. Sign in again.');
    return workspace;
}

/** Auth listeners invalidate synchronously but do SDK work outside the provider callback lock. */
export function createWorkspaceSessionWatcher<T extends { user: { id: string } }>(auth: SetupAuthClient, hooks: SessionHooks<T>) {
    let generation = 0, live = true;
    async function restore(session: WorkspaceSession, run: number) {
        const current = () => live && run === generation;
        try {
            if (!current()) return;
            const workspace = await loadVerifiedWorkspace(auth, session, hooks, current);
            if (workspace && current()) hooks.adopt(workspace);
        } catch (error) { if (current()) { hooks.clear(); hooks.failure(error); } }
        finally { if (current()) hooks.loading(false); }
    }
    return {
        update(session: WorkspaceSession | null) {
            if (!live) return;
            const run = ++generation; hooks.failure(null);
            if (!session) { hooks.clear(); hooks.loading(false); return; }
            // A cold page has no trusted actor yet, only an untrusted location preference.
            // Preserve that preference until the verified workspace revalidates its scope.
            const actor = hooks.currentActor();
            if (actor !== null && actor !== session.user.id) hooks.clear();
            hooks.loading(true);
            queueMicrotask(() => { void restore(session, run); });
        },
        dispose() { live = false; ++generation; },
    };
}
