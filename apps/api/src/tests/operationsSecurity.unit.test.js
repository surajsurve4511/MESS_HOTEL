/** Tenant isolation and optimistic menu-write checks, mocked DB only. Codex, 2026-10-02. */
import { beforeEach,describe,it,expect,vi } from 'vitest';
const { db,replies,queries }=vi.hoisted(()=>({ db:{ from:vi.fn(),rpc:vi.fn() },replies:[],queries:[] }));
vi.mock('../platform/data/supabase.js',()=>({ default:db }));
vi.mock('../platform/observability/logger.js',()=>({ logger:{ error:vi.fn() } }));
import workers from '../operations/staff/workers.routes.js';
import { staffRouter } from '../products/room-service/routes.js';
import teamRouter from '../platform/team/team.routes.js';
const org='10000000-0000-4000-8000-000000000003';
const id='30000000-0000-4000-8000-000000000003';
function query(table) {
    const entry={ table,filters:[] };queries.push(entry);const builder={};
    for (const method of ['select','eq','in','is','order','update','limit']) builder[method]=(...args)=>{
        if(['eq','in'].includes(method)) entry.filters.push([method,...args]);
        if(method==='update') entry.update=args[0];return builder;
    };
    const resolve=()=>{ if(!replies.length) throw new Error('Unexpected query');return replies.shift(); };
    builder.single=builder.maybeSingle=()=>Promise.resolve(resolve());
    builder.then=(a,b)=>Promise.resolve(resolve()).then(a,b);return builder;
}
async function invoke(router,method,path,body={},query={}) {
    const req={ method:method.toUpperCase(),body,query,params:{ id },user:{ org_id:org,id:org } };
    const res={ statusCode:200,status(code){ this.statusCode=code;return this; },set(){return this;},json(body){ this.body=body;return this; } };
    const route=router.stack.find(layer=>layer.route?.path===path && layer.route.methods[method]).route;
    for(const layer of route.stack) { let next=false;await layer.handle(req,res,()=>{ next=true; });if(!next) break; }
    return res;
}
beforeEach(()=>{ replies.length=0;queries.length=0;db.from.mockReset().mockImplementation(query);db.rpc.mockReset(); });
describe('staff listing tenant isolation',()=>{
    it('rejects a foreign location before reading worker personal details',async()=>{
        replies.push({ data:null });const res=await invoke(workers,'get','/',{}, { messId:id });
        expect(res.statusCode).toBe(403);expect(queries).toHaveLength(1);
        expect(queries[0].table).toBe('messes');expect(queries[0].filters).toContainEqual(['eq','org_id',org]);
    });
    it('scopes an authorized location before listing workers',async()=>{
        replies.push({ data:{ id,org_id:org } },{data:{owner_id:org}},{ data:[] });const res=await invoke(workers,'get','/',{}, { messId:id });
        expect(res.statusCode).toBe(200);expect(res.body).toEqual([]);
        expect(queries[2].filters).toContainEqual(['in','mess_id',[id]]);
    });
    it('returns an empty list without worker queries when the account has no locations',async()=>{
        replies.push({data:{owner_id:org}},{ data:[] });expect((await invoke(workers,'get','/')).body).toEqual([]);expect(queries).toHaveLength(2);
    });
    it('fails closed when location ownership lookup fails',async()=>{
        replies.push({ error:{ code:'offline' } });expect((await invoke(workers,'get','/',{},{ messId:id })).statusCode).toBe(500);
        expect(queries).toHaveLength(1);
    });
});
describe('room-service menu optimistic concurrency',()=>{
    const item={ name:'Thali',pricePaise:25000,availableServings:20,expectedRevision:7 };
    it('updates only the owned item at the expected revision',async()=>{
        replies.push({ data:{ id } });expect((await invoke(staffRouter,'patch','/menu/:id',item)).statusCode).toBe(200);
        expect(queries[0].filters).toEqual([['eq','id',id],['eq','org_id',org],['eq','revision',7]]);
        expect(queries[0].update).not.toHaveProperty('revision');
    });
    it('returns a conflict instead of overwriting a guest stock deduction',async()=>{
        replies.push({ data:null });expect((await invoke(staffRouter,'patch','/menu/:id',item)).statusCode).toBe(409);
    });
    it.each([undefined,-1,1.5,'7'])('rejects missing or invalid expected revision %j',async expectedRevision=>{
        expect((await invoke(staffRouter,'patch','/menu/:id',{ ...item,expectedRevision })).statusCode).toBe(400);
        expect(queries).toHaveLength(0);
    });
});
describe('owner team administration contracts',()=>{
    const assignment={memberId:id,messId:id,roleId:id};
    it('uses authenticated owner identity and tenant for role assignment',async()=>{
        db.rpc.mockResolvedValue({data:{assigned:true}});
        expect((await invoke(teamRouter,'post','/roles',assignment)).statusCode).toBe(200);
        expect(db.rpc).toHaveBeenCalledWith('assign_team_role',{p_org:org,p_actor:org,p_subject:id,p_mess:id,p_role:id});
    });
    it('rejects client-supplied account or actor overrides',async()=>{
        expect((await invoke(teamRouter,'post','/roles',{...assignment,orgId:id})).statusCode).toBe(400);
        expect(db.rpc).not.toHaveBeenCalled();
    });
    it.each(['OWNER_REQUIRED','OWNER_ROLE_PROTECTED','MEMBER_NOT_FOUND','LOCATION_NOT_FOUND','ROLE_NOT_ALLOWED'])('safely denies %s',async message=>{
        db.rpc.mockResolvedValue({error:{message}});
        expect((await invoke(teamRouter,'post','/roles',assignment)).statusCode).toBe(403);
    });
    it('returns a generic unavailable response for unknown database failures',async()=>{
        db.rpc.mockResolvedValue({error:{message:'Internal database details'}});
        const response=await invoke(teamRouter,'post','/roles',assignment);
        expect(response.statusCode).toBe(503);expect(response.body.error).not.toContain('Internal');
    });
    it('scopes both assignment profiles and locations to the same account',async()=>{
        for(let i=0;i<6;i++) replies.push({data:[]});
        expect((await invoke(teamRouter,'get','/')).statusCode).toBe(200);
        const memberships=queries.find(query=>query.table==='user_mess_roles');
        expect(memberships.filters).toContainEqual(['eq','profiles.org_id',org]);
        expect(memberships.filters).toContainEqual(['eq','messes.org_id',org]);
        expect(queries.find(query=>query.table==='profiles').filters).toContainEqual(['eq','org_id',org]);
    });
    it('returns a private link once but persists only its hash and authenticated owner scope',async()=>{
        db.rpc.mockResolvedValue({data:{id,expiresAt:'2026-10-09T00:00:00Z'}});
        const response=await invoke(teamRouter,'post','/invitations',{name:'Staff',email:'STAFF@example.invalid',messId:id,roleId:id});
        expect(response.statusCode).toBe(201);expect(response.body.joinPath).toMatch(/^\/join#[a-f0-9]{64}$/);
        const payload=db.rpc.mock.calls[0][1];expect(payload.p_org).toBe(org);expect(payload.p_actor).toBe(org);
        expect(payload.p_email).toBe('staff@example.invalid');expect(payload.p_hash).not.toBe(response.body.joinPath.slice(6));
        expect(payload).not.toHaveProperty('token');
    });
    it('does not create duplicate pending invitations after a lost response',async()=>{
        db.rpc.mockResolvedValue({error:{code:'23505'}});
        expect((await invoke(teamRouter,'post','/invitations',{name:'Staff',email:'staff@example.invalid',messId:id,roleId:id})).statusCode).toBe(409);
    });
    it('revokes only within the authenticated account',async()=>{
        db.rpc.mockResolvedValue({data:{revoked:true}});expect((await invoke(teamRouter,'post','/invitations/:id/revoke',{})).statusCode).toBe(200);
        expect(db.rpc).toHaveBeenCalledWith('revoke_staff_invitation',{p_org:org,p_actor:org,p_id:id});
    });
});
