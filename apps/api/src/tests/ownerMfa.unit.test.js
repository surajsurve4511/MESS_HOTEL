/** Actual router guards with synthetic persistence/claims; no HTTP listener or external provider. */
import { beforeEach, expect, it, vi } from 'vitest';
const f=vi.hoisted(()=>({ owner:null, getClaims:vi.fn(),rpc:vi.fn(),reads:[] }));
vi.mock('../platform/data/supabase.js',()=>({default:{
    auth:{getClaims:f.getClaims},rpc:f.rpc,
    from(table){f.reads.push(table);const q={select:()=>q,eq:()=>q,is:()=>q,order:()=>q,limit:()=>q,
        single:async()=>({data:{owner_id:f.owner}}),then(resolve){return Promise.resolve({data:[]}).then(resolve);}};return q;},
}}));
vi.mock('../platform/observability/logger.js',()=>({logger:{warn:vi.fn(),error:vi.fn()}}));
import team from '../platform/team/team.routes.js';
import contracts from '../products/mess/fixedContracts.routes.js';
import {ownerSecurityStatusSchema} from '@hospitalityos/contracts/owner-security';
const actor='10000000-0000-4000-8000-000000000001',org='10000000-0000-4000-8000-000000000002',resource='10000000-0000-4000-8000-000000000003';
const claims=()=>({sub:actor,aal:'aal2',amr:[{method:'totp',timestamp:Math.floor(Date.now()/1000)-10}]});
const body={
    '/roles':{memberId:resource,messId:resource,roleId:resource},
    '/invitations':{email:'staff@example.invalid',name:'Synthetic staff',messId:resource,roleId:resource},
    '/invitations/:id/revoke':{},
    '/cancellations':{key:resource,contractId:resource,effectiveOn:'2026-10-15',reason:'Synthetic member request'},
    '/credit-notes':{key:resource,invoiceId:resource,amountPaise:100,reason:'Synthetic fee correction',expected:{billedPaise:1000,paidPaise:1000,creditPaise:0}},
};
async function invoke(router,path,method='post',change={}) {
    const req={headers:{authorization:'Bearer synthetic-session'},user:{id:actor,org_id:org},identity:{id:actor,factors:[{status:'verified'}]},
        body:body[path]??{},params:{id:resource},method:method.toUpperCase(),...change};
    const res={statusCode:200,status(value){this.statusCode=value;return this;},set:vi.fn(),json(value){this.body=value;return this;}};
    const stack=[...router.stack.filter(layer=>!layer.route),...router.stack.find(layer=>layer.route?.path===path&&layer.route.methods[method]).route.stack];
    for(const layer of stack){let proceed=false;await layer.handle(req,res,()=>{proceed=true;});if(!proceed)break;}
    return res;
}
beforeEach(()=>{vi.clearAllMocks();f.owner=actor;f.reads.length=0;f.getClaims.mockResolvedValue({data:{claims:claims()}});f.rpc.mockResolvedValue({data:{ok:true}});});
const routes=[[team,'/','get'],[team,'/invitations','get'],[team,'/roles','post'],[team,'/invitations','post'],[team,'/invitations/:id/revoke','post'],[contracts,'/cancellations','post'],[contracts,'/credit-notes','post']];
it.each(routes)('sensitive route denies password-only requests before private reads or RPC (%s %s %s)',async(router,path,method)=>{
    f.getClaims.mockResolvedValue({data:{claims:{...claims(),aal:'aal1'}}});const res=await invoke(router,path,method);
    expect(res.statusCode).toBe(403);expect(res.body.code).toBe('RECENT_MFA_REQUIRED');expect(f.rpc).not.toHaveBeenCalled();expect(f.reads).toEqual(['organizations']);
});
it.each(routes)('sensitive route denies staff and platform-admin ownership substitution (%s %s %s)',async(router,path,method)=>{
    f.owner=resource;const res=await invoke(router,path,method,{user:{id:actor,org_id:org,is_platform_admin:true}});
    expect(res.statusCode).toBe(403);expect(f.getClaims).not.toHaveBeenCalled();expect(f.rpc).not.toHaveBeenCalled();
});
it('owner security status is actor/business bound, recent and credential-free',async()=>{
    const res=await invoke(team,'/security-status','get');expect(ownerSecurityStatusSchema.safeParse(res.body).success).toBe(true);
    expect(res.body.actorId).toBe(actor);expect(res.body.organizationId).toBe(org);expect(JSON.stringify(res.body)).not.toContain('synthetic-session');
});
it('removing verified factors rejects even recently signed AAL2 claims',async()=>{
    const res=await invoke(team,'/roles','post',{identity:{id:actor,factors:[]}});expect(res.statusCode).toBe(403);expect(f.getClaims).not.toHaveBeenCalled();expect(f.rpc).not.toHaveBeenCalled();
});
it('stale recent-auth timestamps reject financial saved-request replays before RPC',async()=>{
    f.getClaims.mockResolvedValue({data:{claims:{...claims(),amr:[{method:'totp',timestamp:Math.floor(Date.now()/1000)-3600}]}}});
    const res=await invoke(contracts,'/credit-notes');expect(res.statusCode).toBe(403);expect(f.rpc).not.toHaveBeenCalled();
});
it('verification outage is retryable and cannot issue an invitation',async()=>{
    f.getClaims.mockRejectedValue(Error('private diagnostics'));const res=await invoke(team,'/invitations');
    expect(res.statusCode).toBe(503);expect(JSON.stringify(res.body)).not.toContain('private');expect(f.rpc).not.toHaveBeenCalled();
});
it('verified owner assignment retains actor/organization scope and reaches the existing transaction',async()=>{
    const res=await invoke(team,'/roles');expect(res.statusCode).toBe(200);expect(f.rpc).toHaveBeenCalledWith('assign_team_role',{
        p_org:org,p_actor:actor,p_subject:resource,p_mess:resource,p_role:resource});
});
it.each(['/cancellations','/credit-notes'])('verified owner financial route reaches its existing scoped RPC: %s',async path=>{
    await invoke(contracts,path);expect(f.rpc).toHaveBeenCalledOnce();expect(f.rpc.mock.calls[0][1]).toMatchObject({p_org:org,p_actor:actor,p_input:body[path]});
});
