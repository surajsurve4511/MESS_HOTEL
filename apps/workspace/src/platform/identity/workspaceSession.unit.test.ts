/** Session restore cancellation and actor binding, no browser/provider. Codex, 2026-10-08. */
import { beforeEach, expect, it, vi } from 'vitest';
import { createWorkspaceSessionWatcher, loadVerifiedWorkspace, type SessionHooks } from './workspaceSession';
const session={access_token:'synthetic-session',user:{id:'actor-a'}};
const identity={id:'actor-a',email_confirmed_at:'2026-10-08'};
const workspace={user:{id:'actor-a'},organization:{id:'business-a'}};
const auth={getSession:vi.fn(),getUser:vi.fn()};
let actor:string|null;
let hooks:SessionHooks<typeof workspace>;
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
beforeEach(()=>{
    vi.clearAllMocks();actor=null;
    auth.getUser.mockResolvedValue({data:{user:identity},error:null});
    hooks={currentActor:()=>actor,clear:vi.fn(()=>{actor=null}),loading:vi.fn(),failure:vi.fn(),saveToken:vi.fn(),
        load:vi.fn().mockResolvedValue(workspace),adopt:vi.fn(value=>{actor=value.user.id})};
});
it('verifies the current confirmed identity and context before adopting',async()=>{
    const watcher=createWorkspaceSessionWatcher(auth,hooks);watcher.update(session);await tick();
    expect(hooks.adopt).toHaveBeenCalledExactlyOnceWith(workspace);expect(auth.getUser).toHaveBeenCalledWith(session.access_token);
    expect(auth.getUser).toHaveBeenCalledWith();expect(hooks.loading).toHaveBeenLastCalledWith(false);
});
it('SDK work starts outside the synchronous auth callback',async()=>{
    const watcher=createWorkspaceSessionWatcher(auth,hooks);watcher.update(session);
    expect(auth.getUser).not.toHaveBeenCalled();await tick();expect(auth.getUser).toHaveBeenCalled();
});
it('signout invalidates a delayed context response and clears cached authority',async()=>{
    let finish!:(value:typeof workspace)=>void;hooks.load=vi.fn(()=>new Promise<typeof workspace>(resolve=>{finish=resolve}));
    const watcher=createWorkspaceSessionWatcher(auth,hooks);watcher.update(session);await tick();watcher.update(null);
    finish(workspace);await tick();expect(hooks.adopt).not.toHaveBeenCalled();expect(actor).toBeNull();
});
it('switching identity clears the old context immediately and only adopts the latest identity',async()=>{
    actor='actor-a';let finish!:(value:typeof workspace)=>void;
    hooks.load=vi.fn().mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve})).mockResolvedValueOnce({user:{id:'actor-b'},organization:{id:'business-b'}});
    const watcher=createWorkspaceSessionWatcher(auth,hooks);watcher.update(session);await tick();
    auth.getUser.mockResolvedValue({data:{user:{...identity,id:'actor-b'}},error:null});
    watcher.update({...session,user:{id:'actor-b'}});expect(actor).toBeNull();await tick();finish(workspace);await tick();
    expect(hooks.adopt).toHaveBeenCalledTimes(1);expect(actor).toBe('actor-b');
});
it('cleanup invalidates pending responses without mutating a replacement component',async()=>{
    let finish!:(value:typeof workspace)=>void;hooks.load=vi.fn(()=>new Promise<typeof workspace>(resolve=>{finish=resolve}));
    const watcher=createWorkspaceSessionWatcher(auth,hooks);watcher.update(session);await tick();watcher.dispose();
    finish(workspace);await tick();expect(hooks.adopt).not.toHaveBeenCalled();
});
it.each([null,{...identity,id:'actor-b'},{...identity,email_confirmed_at:undefined}])('unconfirmed/misbound identity %j never reaches private context',async user=>{
    auth.getUser.mockResolvedValue({data:{user},error:null});const watcher=createWorkspaceSessionWatcher(auth,hooks);watcher.update(session);await tick();
    expect(hooks.load).not.toHaveBeenCalled();expect(hooks.adopt).not.toHaveBeenCalled();expect(hooks.failure).toHaveBeenLastCalledWith(expect.any(Error));
});
it('wrong-context and late account switching are rejected before adoption',async()=>{
    hooks.load=vi.fn().mockResolvedValueOnce({user:{id:'actor-b'}});
    await expect(loadVerifiedWorkspace(auth,session,hooks)).rejects.toThrow('Workspace identity');
    hooks.load=vi.fn().mockResolvedValue(workspace);auth.getUser.mockResolvedValueOnce({data:{user:identity}}).mockResolvedValueOnce({data:{user:{...identity,id:'actor-b'}}});
    await expect(loadVerifiedWorkspace(auth,session,hooks)).rejects.toThrow('account changed');
});
it('refreshing a known identity revalidates membership instead of trusting the old store',async()=>{
    actor='actor-a';const watcher=createWorkspaceSessionWatcher(auth,hooks);watcher.update(session);await tick();
    expect(hooks.load).toHaveBeenCalledOnce();expect(hooks.adopt).toHaveBeenCalledOnce();
});
it('verification outage clears stale private state and exposes an honest retry error',async()=>{
    actor='actor-a';hooks.load=vi.fn().mockRejectedValue(Error('Business context unavailable'));
    const watcher=createWorkspaceSessionWatcher(auth,hooks);watcher.update(session);await tick();
    expect(actor).toBeNull();expect(hooks.adopt).not.toHaveBeenCalled();expect(hooks.failure).toHaveBeenLastCalledWith(expect.any(Error));
});
it('cold restore preserves the location preference until verified scope is adopted', async () => {
    const watcher = createWorkspaceSessionWatcher(auth, hooks);
    watcher.update(session);
    expect(hooks.clear).not.toHaveBeenCalled();
    expect(hooks.adopt).not.toHaveBeenCalled();
    await tick();
    expect(hooks.clear).not.toHaveBeenCalled();
    expect(hooks.adopt).toHaveBeenCalledExactlyOnceWith(workspace);
});
it('a cold restore that fails verification still clears the saved preference and authority', async () => {
    hooks.load = vi.fn().mockRejectedValue(Error('Unavailable'));
    const watcher = createWorkspaceSessionWatcher(auth, hooks);
    watcher.update(session);
    await tick();
    expect(hooks.clear).toHaveBeenCalledOnce();
    expect(hooks.adopt).not.toHaveBeenCalled();
});
