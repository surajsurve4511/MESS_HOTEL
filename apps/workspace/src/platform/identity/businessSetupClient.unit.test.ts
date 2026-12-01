/** Setup identity changes, retries and draft validation, no browser. Codex, 2026-10-08. */
import { beforeEach, expect, it, vi } from 'vitest';
import { setupDraft, submitBusinessSetup, type SetupIdentity } from './businessSetupClient';

const identity: SetupIdentity = { id:'test-owner',email:'owner@example.invalid',email_confirmed_at:'2026-10-08T00:00:00Z',
    user_metadata:{name:'Test Owner',org_name:'Test Mess',business_tag:'test-mess',product:'mess'} };
const auth = { getSession:vi.fn(),getUser:vi.fn() };
const api = { completeBusinessSetup:vi.fn(),me:vi.fn() };
const saveToken=vi.fn();
beforeEach(()=>{
    vi.clearAllMocks();auth.getSession.mockResolvedValue({data:{session:{access_token:'synthetic-session'}},error:null});
    auth.getUser.mockResolvedValue({data:{user:identity},error:null});
    api.completeBusinessSetup.mockResolvedValue({created:false});api.me.mockResolvedValue({user:{id:identity.id}});
});
it('prefills draft from text only, with explicit timezone and verified email defaults',()=>{
    expect(setupDraft(identity)).toEqual({name:'Test Owner',businessName:'Test Mess',businessTag:'test-mess',product:'mess',phone:'',timezone:'Asia/Kolkata',billingEmail:identity.email});
    expect(setupDraft({...identity,user_metadata:{name:{injected:true},product:'invalid',is_super_admin:true}})).toMatchObject({name:'',product:'mess'});
});
it('submits with the verified current session and returns matching business context',async()=>{
    const draft=setupDraft(identity);expect(await submitBusinessSetup(auth,api,draft,identity.id,saveToken)).toEqual({user:{id:identity.id}});
    expect(auth.getUser).toHaveBeenCalledWith('synthetic-session');expect(saveToken).toHaveBeenCalledWith('synthetic-session');
    expect(api.completeBusinessSetup).toHaveBeenCalledWith(draft);expect(api.me).toHaveBeenCalledOnce();
});
it('rejects invalid setup before contacting authentication or creating records',async()=>{
    await expect(submitBusinessSetup(auth,api,{...setupDraft(identity),businessTag:'bad tag'},identity.id,saveToken)).rejects.toThrow('Check your business details');
    expect(auth.getSession).not.toHaveBeenCalled();expect(api.completeBusinessSetup).not.toHaveBeenCalled();
});
it.each([null,{...identity,id:'other-owner'},{...identity,email_confirmed_at:undefined}])('rejects missing, switched or unconfirmed identity %j',async user=>{
    auth.getUser.mockResolvedValueOnce({data:{user},error:null});
    await expect(submitBusinessSetup(auth,api,setupDraft(identity),identity.id,saveToken)).rejects.toThrow('session changed');
    expect(api.completeBusinessSetup).not.toHaveBeenCalled();expect(saveToken).not.toHaveBeenCalled();
});
it('rejects missing or unverifiable session without writes',async()=>{
    auth.getSession.mockResolvedValueOnce({data:{session:null},error:null});
    await expect(submitBusinessSetup(auth,api,setupDraft(identity),identity.id,saveToken)).rejects.toThrow('Sign in again');
    auth.getUser.mockResolvedValueOnce({data:{user:identity},error:new Error('offline')});
    await expect(submitBusinessSetup(auth,api,setupDraft(identity),identity.id,saveToken)).rejects.toThrow('session changed');
    expect(api.completeBusinessSetup).not.toHaveBeenCalled();
});
it('cannot adopt another identity from a delayed business context response',async()=>{
    api.me.mockResolvedValueOnce({user:{id:'other-owner'}});
    await expect(submitBusinessSetup(auth,api,setupDraft(identity),identity.id,saveToken)).rejects.toThrow('session changed');
});
it('rejects an account switch that occurs while setup context is being loaded',async()=>{
    auth.getUser.mockResolvedValueOnce({data:{user:identity},error:null}).mockResolvedValueOnce({data:{user:{...identity,id:'other-owner'}},error:null});
    await expect(submitBusinessSetup(auth,api,setupDraft(identity),identity.id,saveToken)).rejects.toThrow('session changed');
});
it('leaves a saved setup retryable when context read fails',async()=>{
    api.me.mockRejectedValueOnce(new Error('Context unavailable'));
    await expect(submitBusinessSetup(auth,api,setupDraft(identity),identity.id,saveToken)).rejects.toThrow('Context unavailable');
    await expect(submitBusinessSetup(auth,api,setupDraft(identity),identity.id,saveToken)).resolves.toEqual({user:{id:identity.id}});
    expect(api.completeBusinessSetup).toHaveBeenCalledTimes(2);
});
