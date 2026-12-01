/** Owner checks, subscription gates and trial router with an isolated mock database. Codex, 2026-10-01. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
const { db, replies, log } = vi.hoisted(() => ({ db:{ from:vi.fn(),rpc:vi.fn() },replies:[],log:[] }));
vi.mock('../platform/data/supabase.js', () => ({ default:db }));
vi.mock('../platform/observability/logger.js', () => ({ logger:{ error:vi.fn() } }));
import router from '../platform/subscriptions/products.routes.js';
import { requireProduct,requireProductOwner,requireAnyProduct,verifyPublicLocationProduct } from '../platform/subscriptions/products.js';
import { requireRole,requirePolicy } from '../platform/security/security.js';
const org='10000000-0000-4000-8000-000000000001';
const owner='20000000-0000-4000-8000-000000000001';
function query(table) {
    const entry={ table,filters:[] };log.push(entry);
    const builder={};
    for (const method of ['select','eq','in']) builder[method]=(...args)=>{ if(method!=='select') entry.filters.push(args);return builder; };
    const resolve=()=>{ if(!replies.length) throw new Error('Unexpected database query');return replies.shift(); };
    builder.single=builder.maybeSingle=()=>Promise.resolve(resolve());
    builder.then=(a,b)=>Promise.resolve(resolve()).then(a,b);
    return builder;
}
function context(method='POST',body={}) {
    const req={ method,body,user:{ id:owner,org_id:org } };
    const res={ statusCode:200,status(code){ this.statusCode=code;return this; },json(body){ this.body=body;return this; } };
    return { req,res,next:vi.fn() };
}
async function invoke(path,body) {
    const route=router.stack.find(layer=>layer.route?.path===path && layer.route.methods.post).route;
    const { req,res }=context('POST',body);
    for (const layer of route.stack) {
        let next=false;await layer.handle(req,res,()=>{ next=true; });if(!next) break;
    }
    return res;
}
beforeEach(()=>{ log.length=0;replies.length=0;db.from.mockReset().mockImplementation(query);db.rpc.mockReset(); });
describe('product authorization',()=>{
    it.each(['GET','POST','PATCH','DELETE'])('unactivated products cannot be accessed with %s',async method=>{
        replies.push({data:null});const {req,res,next}=context(method);
        await requireProduct('restaurant')(req,res,next);expect(res.statusCode).toBe(402);expect(next).not.toHaveBeenCalled();
        expect(log[0].filters).toContainEqual(['product_id','restaurant']);
    });
    it('StayServe requires only its own active subscription',async()=>{
        replies.push({data:{status:'trial',current_period_end:'2099-01-01'}});const {req,res,next}=context();
        await requireProduct('room_service')(req,res,next);expect(next).toHaveBeenCalled();expect(log).toHaveLength(1);
        expect(log[0].filters).toContainEqual(['product_id','room_service']);
    });
    it.each(['GET','POST'])('shared recipes reject missing owning subscriptions for %s',async method=>{
        replies.push({data:[]});const {req,res,next}=context(method);
        await requireAnyProduct(['mess','restaurant'])(req,res,next);expect(res.statusCode).toBe(402);expect(next).not.toHaveBeenCalled();
        expect(log[0].filters).toContainEqual(['product_id',['mess','restaurant']]);
        expect(log[0].filters).toContainEqual(['org_id',org]);
    });
    it('shared recipes preserve expired reads but reject writes',async()=>{
        for(const method of ['GET','POST']) {
            replies.push({data:[{status:'active',current_period_end:'2000-01-01'}]});const {req,res,next}=context(method);
            await requireAnyProduct(['mess','restaurant'])(req,res,next);expect(next).toHaveBeenCalledTimes(method==='GET'?1:0);
        }
    });
    it('shared recipes fail closed on database failure',async()=>{
        replies.push({error:{message:'private'}});const {req,res,next}=context();
        await requireAnyProduct(['mess','restaurant'])(req,res,next);expect(res.statusCode).toBe(503);expect(next).not.toHaveBeenCalled();expect(res.body.error).not.toContain('private');
    });
    it.each([null,{org_id:org,organizations:{approval_status:'suspended'}}])('public ordering denies unavailable or suspended locations',async data=>{
        replies.push({data});expect(await verifyPublicLocationProduct('location','restaurant')).toBeFalsy();expect(log).toHaveLength(1);
    });
    it('public ordering scopes subscription lookup to the server-resolved business',async()=>{
        replies.push({data:{org_id:org,organizations:{approval_status:'active'}}},{data:{status:'active',current_period_end:'2099-01-01'}});
        expect(await verifyPublicLocationProduct('location','restaurant')).toBe(true);
        expect(log[1].filters).toEqual([['org_id',org],['product_id','restaurant']]);
    });
    it('only allows the persisted organization owner to manage billing',async()=>{
        replies.push({ data:{ owner_id:owner } });const {req,res,next}=context();
        await requireProductOwner(req,res,next);expect(next).toHaveBeenCalled();expect(log[0].filters).toContainEqual(['id',org]);
    });
    it('rejects a non-owner even in a single-user organization',async()=>{
        replies.push({ data:{ owner_id:'some-other-user' } });const {req,res,next}=context();
        await requireProductOwner(req,res,next);expect(res.statusCode).toBe(403);expect(next).not.toHaveBeenCalled();
    });
    it('fails closed when owner verification is unavailable',async()=>{
        replies.push({ error:{ message:'offline' } });const {req,res,next}=context();
        await requireProductOwner(req,res,next);expect(res.statusCode).toBe(503);expect(next).not.toHaveBeenCalled();
    });
    it('allows read-only access but refuses writes after expiration',async()=>{
        for (const method of ['GET','POST']) {
            replies.push({ data:{ status:'active',current_period_end:'2000-01-01' } });const {req,res,next}=context(method);
            await requireProduct('mess')(req,res,next);
            expect(next).toHaveBeenCalledTimes(method==='GET' ? 1:0);if(method==='POST') expect(res.statusCode).toBe(402);
        }
        expect(log.every(entry=>entry.filters.some(([key,value])=>key==='org_id' && value===org))).toBe(true);
    });
    it('never lets a subscription lookup failure grant writes',async()=>{
        replies.push({ error:{ code:'missing_table' } });const {req,res,next}=context();
        await requireProduct('restaurant')(req,res,next);expect(res.statusCode).toBe(503);expect(next).not.toHaveBeenCalled();
    });
    it('checks role names across all allowed roles rather than treating admin as a policy',async()=>{
        replies.push({ data:{ owner_id:'another-owner' } },{ data:[{ mess_id:'location', roles:{ org_id:org,name:'manager' } }] });
        const {req,res,next}=context();await requireRole('admin','owner','manager')(req,res,next);expect(next).toHaveBeenCalled();
        expect(log[1].filters).toContainEqual(['messes.org_id',org]);
    });
    it('does not escalate subscriber roles to administrators',async()=>{
        replies.push({ data:{ owner_id:'another-owner' } },{ data:[{ mess_id:'location', roles:{ org_id:org,name:'subscriber' } }] });
        const {req,res,next}=context();await requireRole('admin','manager')(req,res,next);expect(res.statusCode).toBe(403);expect(next).not.toHaveBeenCalled();
    });
    it('does not use profile-count fallback for IAM permissions',async()=>{
        replies.push({ data:{ owner_id:'another-owner' } },{ data:[] });const {req,res,next}=context();
        await requirePolicy('orders:Manage')(req,res,next);expect(res.statusCode).toBe(403);expect(log).toHaveLength(2);expect(next).not.toHaveBeenCalled();
    });
});
describe('trial input and replay behavior',()=>{
    it('starts a server-defined 14-day trial for the authenticated account only',async()=>{
        replies.push({ data:{ owner_id:owner } });db.rpc.mockResolvedValue({ data:{ status:'trial' } });
        const res=await invoke('/trial',{ product:'room_service' });expect(res.statusCode).toBe(201);
        expect(db.rpc).toHaveBeenCalledWith('start_product_trial',{ p_org_id:org,p_product_id:'room_service',p_trial_days:14 });
    });
    it('rejects unknown products before RPC execution',async()=>{
        replies.push({ data:{ owner_id:owner } });const res=await invoke('/trial',{ product:'premium' });expect(res.statusCode).toBe(400);expect(db.rpc).not.toHaveBeenCalled();
    });
    it('returns a conflict when the one-time trial has already been used',async()=>{
        replies.push({ data:{ owner_id:owner } });db.rpc.mockResolvedValue({ error:{ message:'TRIAL_ALREADY_USED' } });
        expect((await invoke('/trial',{ product:'mess' })).statusCode).toBe(409);
    });
});
