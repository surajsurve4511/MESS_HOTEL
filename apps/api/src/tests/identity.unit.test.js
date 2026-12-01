/** Account authority, setup retry and password-client isolation. Codex, 2026-10-08. */
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
const fixture = vi.hoisted(() => ({
    db: { from:vi.fn(),rpc:vi.fn(),auth:{getUser:vi.fn(),admin:{updateUserById:vi.fn()}} },
    verifier: { auth:{signInWithPassword:vi.fn(),signOut:vi.fn()} },
    createClient:vi.fn(),log:vi.fn(), profile:null,error:null,ownerId:null,settings:null,
}));
vi.mock('../platform/data/supabase.js', () => ({ default:fixture.db }));
vi.mock('../platform/observability/logger.js', () => ({ logger:{warn:fixture.log} }));
vi.mock('@supabase/supabase-js', () => ({ createClient:fixture.createClient }));
import router, { authenticateToken } from '../platform/identity/auth.routes.js';
import { verifiedIdentity } from '../platform/identity/verifiedIdentity.js';
import { verifyCurrentPassword } from '../platform/identity/passwordVerification.js';

const userId='20000000-0000-4000-8000-000000000001', orgId='20000000-0000-4000-8000-000000000002';
const identity={id:userId,email:'verified@example.invalid',email_confirmed_at:'2026-10-08T00:00:00Z'};
const setup={name:'TEST ONLY owner',businessName:'TEST ONLY mess',businessTag:'test-only-mess',product:'mess',phone:'',timezone:'Asia/Kolkata',billingEmail:'billing@example.invalid'};
const result={profileId:userId,organizationId:orgId,created:true,settings:{timezone:setup.timezone,billingEmail:setup.billingEmail}};
function context(header='Bearer synthetic-access-session', body={}) {
    return { req:{headers:{authorization:header},body},res:{statusCode:200,status(code){this.statusCode=code;return this;},set:vi.fn(),json(body){this.body=body;return this;}} };
}
async function invoke(method,path,body,header) {
    const {req,res}=context(header,body);
    for (const layer of router.stack.find(layer=>layer.route?.path===path && layer.route.methods[method]).route.stack) {
        let next=false;await layer.handle(req,res,()=>{next=true;});if(!next)break;
    }
    return res;
}
beforeEach(()=>{
    vi.clearAllMocks();fixture.profile={id:userId,org_id:orgId,organizations:{approval_status:'active'}};fixture.error=null;
    fixture.ownerId=userId;fixture.settings={timezone:'Asia/Kolkata',billing_email:setup.billingEmail};
    fixture.db.auth.getUser.mockResolvedValue({data:{user:identity},error:null});
    fixture.db.rpc.mockResolvedValue({data:result,error:null});fixture.db.auth.admin.updateUserById.mockResolvedValue({error:null});
    fixture.db.from.mockImplementation(table=>{const query={};for(const key of ['select','eq','update'])query[key]=()=>query;
        query.maybeSingle=query.single=async()=>({data:table==='organizations'?{owner_id:fixture.ownerId}:table==='organization_setup_settings'?fixture.settings:fixture.profile,error:fixture.error});return query;});
    fixture.createClient.mockReturnValue(fixture.verifier);
    fixture.verifier.auth.signInWithPassword.mockResolvedValue({data:{user:identity,session:{access_token:'synthetic-reauth-session'}},error:null});
    fixture.verifier.auth.signOut.mockResolvedValue({error:null});
    vi.stubEnv('SUPABASE_URL','https://provider.example.invalid');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','synthetic-test-configuration');
});
afterEach(()=>vi.unstubAllEnvs());

it.each([undefined,'','Basic x','Bearer','Bearer a b','Bearer a,b',['Bearer a'],'Bearer '+ 'a'.repeat(8192)])('rejects malformed bearer header before provider access: %j',async header=>{
    const {req,res}=context(header);req.headers.authorization=header;
    expect(await verifiedIdentity(req,res)).toBeNull();expect(res.statusCode).toBe(401);expect(fixture.db.auth.getUser).not.toHaveBeenCalled();
});
it('accepts case-insensitive bearer scheme and verifies the exact token',async()=>{
    const {req,res}=context('bearer synthetic-access-session');expect(await verifiedIdentity(req,res)).toEqual(identity);
    expect(fixture.db.auth.getUser).toHaveBeenCalledWith('synthetic-access-session');
});
it.each([null,{...identity,email:null},{...identity,email_confirmed_at:null},{...identity,deleted_at:'2026-10-08'},
    {...identity,banned_until:'2099-01-01T00:00:00Z'}])('rejects missing/unconfirmed/deleted/banned identity %j',async user=>{
    fixture.db.auth.getUser.mockResolvedValue({data:{user}});const {req,res}=context();
    expect(await verifiedIdentity(req,res)).toBeNull();expect([401,403]).toContain(res.statusCode);
});
it.each([500,503,429,undefined])('treats provider error %j as unavailable without exposing diagnostics',async status=>{
    fixture.db.auth.getUser.mockResolvedValue({error:{status,message:'private provider details'},data:{user:null}});
    const {req,res}=context();await verifiedIdentity(req,res);expect(res.statusCode).toBe(503);
    expect(JSON.stringify(res.body)).not.toContain('private');expect(fixture.log.mock.calls.flat().join(' ')).not.toContain('private');
});
it('maps rejected session to signin and thrown network failure to retry',async()=>{
    fixture.db.auth.getUser.mockResolvedValueOnce({error:{status:401}});let ctx=context();await verifiedIdentity(ctx.req,ctx.res);expect(ctx.res.statusCode).toBe(401);
    fixture.db.auth.getUser.mockRejectedValueOnce(new Error('private network detail'));ctx=context();await verifiedIdentity(ctx.req,ctx.res);expect(ctx.res.statusCode).toBe(503);
});
it('distinguishes membership read outage, absent membership and broken organization',async()=>{
    const check=async()=>{const {req,res}=context();const next=vi.fn();await authenticateToken(req,res,next);expect(next).not.toHaveBeenCalled();return res;};
    fixture.error={message:'private SQL'};expect((await check()).statusCode).toBe(503);
    fixture.error=null;fixture.profile=null;expect((await check()).body.code).toBe('BUSINESS_SETUP_REQUIRED');
    fixture.profile={id:userId,org_id:orgId};expect((await check()).body.code).toBe('WORKSPACE_REPAIR_REQUIRED');
});
it('keeps verified actor separate from profile context and ignores client role metadata',async()=>{
    const {req,res}=context();req.body={is_super_admin:true,org_id:'foreign'};const next=vi.fn();await authenticateToken(req,res,next);
    expect(next).toHaveBeenCalledOnce();expect(req.identity.id).toBe(userId);expect(req.user.org_id).toBe(orgId);expect(req.user.is_super_admin).toBe(false);
});
it('a misbound membership response cannot grant the verified actor another identity’s profile',async()=>{
    fixture.profile={...fixture.profile,id:orgId,is_super_admin:true};
    const {req,res}=context();const next=vi.fn();await authenticateToken(req,res,next);
    expect(res.statusCode).toBe(503);expect(next).not.toHaveBeenCalled();expect(req.user).toBeUndefined();
});
it('business-tag outages cannot report an ID as available',async()=>{
    fixture.error={message:'private SQL'};
    const {req,res}=context();req.query={tag:'test-only-mess'};
    await router.stack.find(layer=>layer.route?.path==='/check-business-tag').route.stack[0].handle(req,res);
    expect(res.statusCode).toBe(503);expect(res.body.available).toBeUndefined();expect(JSON.stringify(res.body)).not.toContain('private SQL');
});
it('explicit setup binds validated details to the verified UUID and returns one result',async()=>{
    const res=await invoke('post','/business-setup',setup);
    expect(res.statusCode).toBe(201);expect(res.body.data).toEqual(result);
    expect(fixture.db.rpc).toHaveBeenCalledWith('complete_owner_workspace_setup',{p_auth_user:userId,p_details:setup});
    fixture.db.rpc.mockResolvedValueOnce({data:{...result,created:false}});expect((await invoke('post','/business-setup',setup)).statusCode).toBe(200);
});
it.each([{...setup,actorId:userId},{...setup,is_super_admin:true},{...setup,name:' '},{...setup,timezone:'invalid'},
    {...setup,businessTag:'Bad Tag'},{...setup,billingEmail:'invalid'}])('rejects invalid or authority-bearing setup details %j',async body=>{
    expect((await invoke('post','/business-setup',body)).statusCode).toBe(400);expect(fixture.db.rpc).not.toHaveBeenCalled();
});
it('unknown actor or missing transaction result never becomes successful setup',async()=>{
    for(const data of [null,{}, {...result,profileId:orgId}]){
        fixture.db.rpc.mockResolvedValueOnce({data});expect((await invoke('post','/business-setup',setup)).statusCode).toBe(503);
    }
});
it('billing setup reads are scoped to the owner business and do not expose a false default',async()=>{
    expect((await invoke('get','/business-setup')).body).toEqual({organizationId:orgId,settings:{timezone:'Asia/Kolkata',billingEmail:setup.billingEmail}});
    fixture.settings=null;expect((await invoke('get','/business-setup')).body.settings).toBeNull();
    fixture.ownerId='other-owner';fixture.db.from.mockClear();expect((await invoke('get','/business-setup')).statusCode).toBe(403);
    expect(fixture.db.from).not.toHaveBeenCalledWith('organization_setup_settings');
});
it('a billing setup read outage never pretends that no billing contact was recorded',async()=>{
    fixture.error={message:'private SQL'};const res=await invoke('get','/business-setup');
    expect(res.statusCode).toBe(503);expect(res.body.settings).toBeUndefined();expect(JSON.stringify(res.body)).not.toContain('private SQL');
});
it.each(['BUSINESS_TAG_TAKEN','MEMBERSHIP_ALREADY_ATTACHED','WORKSPACE_REPAIR_REQUIRED'])('returns actionable known setup conflict %s',async message=>{
    fixture.db.rpc.mockResolvedValueOnce({error:{message}});const res=await invoke('post','/business-setup',setup);
    expect(res.statusCode).toBe(409);expect(res.body.code).toBe(message);
});
it('password verification uses a separate disposable client bound to verified identity',async()=>{
    expect(await verifyCurrentPassword(identity,'synthetic-password-input')).toEqual({verified:true,unavailable:false});
    expect(fixture.createClient).toHaveBeenCalledWith('https://provider.example.invalid','synthetic-test-configuration',{
        auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false},
    });
    expect(fixture.verifier.auth.signInWithPassword).toHaveBeenCalledWith({email:identity.email,password:'synthetic-password-input'});
    expect(fixture.verifier.auth.signOut).toHaveBeenCalledWith({scope:'local'});
});
it('password change verifies Auth email and never updates another returned identity',async()=>{
    fixture.verifier.auth.signInWithPassword.mockResolvedValueOnce({data:{user:{id:orgId},session:{access_token:'synthetic-other-session'}}});
    const body={currentPassword:'synthetic-old-input',newPassword:'synthetic-new-input'};
    expect((await invoke('put','/change-password',body)).statusCode).toBe(401);expect(fixture.db.auth.admin.updateUserById).not.toHaveBeenCalled();
    expect((await invoke('put','/change-password',body)).statusCode).toBe(200);
    expect(fixture.db.auth.admin.updateUserById).toHaveBeenCalledWith(userId,{password:body.newPassword});
});
it.each([401,503])('password provider failure %s prevents updates and preserves retry semantics',async status=>{
    fixture.verifier.auth.signInWithPassword.mockResolvedValueOnce({error:{status,message:'private detail'}});
    const res=await invoke('put','/change-password',{currentPassword:'synthetic-input',newPassword:'synthetic-new-input'});
    expect(res.statusCode).toBe(status);expect(fixture.db.auth.admin.updateUserById).not.toHaveBeenCalled();expect(JSON.stringify(res.body)).not.toContain('private');
});
