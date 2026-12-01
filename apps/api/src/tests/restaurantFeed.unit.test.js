/** Current persisted API feed scope with synthetic persistence; no network. Codex, 2026-10-08. */
import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db: { from: vi.fn() }, replies: [], queries: [] }));
vi.mock('../platform/data/supabase.js', () => ({ default: state.db }));
vi.mock('../platform/observability/logger.js', () => ({ logger: { error: vi.fn() }, events: {}, trackEvent: vi.fn() }));
import router from '../products/restaurant/staff.routes.js';
const org='10000000-0000-4000-8000-000000000001', actor='20000000-0000-4000-8000-000000000001';
const siteA='30000000-0000-4000-8000-000000000001', siteB='30000000-0000-4000-8000-000000000002';
const grant = (mess_id=siteA,name='chef',roleOrg=org) => ({ mess_id, roles: { org_id: roleOrg,name } });
function query(table) {
    const entry={ table,calls:[],executed:false };state.queries.push(entry);const builder={};
    for(const method of ['select','eq','in','order','limit'])builder[method]=(...args)=>{entry.calls.push([method,...args]);return builder;};
    const reply=()=>{entry.executed=true;if(!state.replies.length)throw Error('Unexpected synthetic read');return state.replies.shift();};
    builder.single=builder.maybeSingle=()=>Promise.resolve(reply());builder.then=(a,b)=>Promise.resolve(reply()).then(a,b);return builder;
}
async function invoke(path,messId=siteA) {
    const req={ user:{id:actor,org_id:org},query:messId===null?{}:{messId},params:{} };
    const res={statusCode:200,set:vi.fn(),status(n){this.statusCode=n;return this;},json(body){this.body=body;return this;}};
    await router.stack.find(layer=>layer.route?.path===path&&layer.route.methods.get).route.stack[0].handle(req,res);
    return res;
}
function scoped(grants=[grant()],site=siteA) {state.replies.push({data:{id:site,org_id:org}},{data:{owner_id:'another-owner'}},{data:grants});}
beforeEach(()=>{state.replies.length=state.queries.length=0;state.db.from.mockReset().mockImplementation(query);});
it.each(['/orders','/kot'])('%s uses stored location authority and disables response caching',async path=>{
    scoped();state.replies.push({data:[{id:'TEST ONLY row',mess_id:siteA,status:'pending'}]});const res=await invoke(path);
    expect(res.statusCode).toBe(200);expect(res.set).toHaveBeenCalledWith('Cache-Control','no-store');
    const feed=state.queries.find(q=>['restaurant_orders','kitchen_order_tickets'].includes(q.table));
    expect(feed.calls).toContainEqual(['eq','mess_id',siteA]);expect(feed.executed).toBe(true);
});
it.each(['/orders','/kot'])('%s denies an unassigned location despite business membership',async path=>{
    scoped([grant(siteA)],siteB);const res=await invoke(path,siteB);expect(res.statusCode).toBe(403);
    expect(state.queries.some(q=>['restaurant_orders','kitchen_order_tickets'].includes(q.table)&&q.executed)).toBe(false);
});
it.each(['member','customer','subscriber','',undefined])('non-operating role %j cannot read the feed',async name=>{
    scoped([{mess_id:siteA,roles:{org_id:org,name}}]);expect((await invoke('/orders')).statusCode).toBe(403);
});
it('a foreign role cannot authorize an own-business location',async()=>{scoped([grant(siteA,'chef','foreign-org')]);expect((await invoke('/kot')).statusCode).toBe(403);});
it('grant removal stops the next request even with the same actor',async()=>{
    scoped();state.replies.push({data:[]});expect((await invoke('/orders')).statusCode).toBe(200);
    scoped([]);expect((await invoke('/orders')).statusCode).toBe(403);
});
it('an all-location order feed intersects current grants',async()=>{
    state.replies.push({data:{owner_id:'another-owner'}},{data:[grant(siteA)]},{data:[{id:siteA},{id:siteB}]},{data:[]});
    expect((await invoke('/orders',null)).statusCode).toBe(200);
    expect(state.queries.find(q=>q.table==='restaurant_orders').calls).toContainEqual(['in','mess_id',[siteA]]);
});
it.each(['/orders','/kot'])('%s persistence failure is an error rather than an empty feed',async path=>{
    scoped();state.replies.push({error:{message:'private diagnostic'}});const res=await invoke(path);
    expect(res.statusCode).toBe(500);expect(Array.isArray(res.body)).toBe(false);expect(JSON.stringify(res.body)).not.toContain('private');
});
it('missing kitchen location cannot trigger an unscoped read',async()=>{expect((await invoke('/kot',null)).statusCode).toBe(400);expect(state.queries).toHaveLength(0);});

it.each([
    ['pending', {'orders:manage':true}, ['confirmed']],
    ['pending', {'orders:TransitionVoid':true}, ['rejected','cancelled']],
    ['preparing', {'orders:TransitionKitchen':true}, ['partially_ready','ready']],
    ['ready', {'orders:TransitionFloor':true}, ['served']],
    ['served', {'orders:TransitionBilling':true}, ['billed','paid']],
    ['served', {}, []],
])('order feed status %s advertises only current matching-location actions',async(status,permissions,expected)=>{
    scoped([{mess_id:siteA,roles:{org_id:org,name:'staff',permissions}}, {mess_id:siteB,roles:{org_id:org,name:'manager',permissions:{'*':true}}}]);
    state.replies.push({data:[{id:'fixture',mess_id:siteA,status}]});
    const res=await invoke('/orders');expect(res.body[0].allowed_transitions).toEqual(expected);
});
it.each([true,false])('kitchen feed advertises action capability %j separately from read access',async allowed=>{
    scoped([{mess_id:siteA,roles:{org_id:org,name:'staff',permissions:allowed?{'orders:TransitionKitchen':true}:{}}}]);
    state.replies.push({data:[{id:'fixture',mess_id:siteA,status:'new'}]});
    expect((await invoke('/kot')).body[0].can_update_status).toBe(allowed);
});
it('an all-location feed cannot merge action permissions between locations',async()=>{
    state.replies.push({data:{owner_id:'another-owner'}},{data:[
        {mess_id:siteA,roles:{org_id:org,name:'chef',permissions:{'orders:TransitionKitchen':true}}},
        {mess_id:siteB,roles:{org_id:org,name:'cashier',permissions:{'orders:TransitionBilling':true}}}
    ]},{data:[{id:siteA},{id:siteB}]},{data:[{id:'fixture-a',mess_id:siteA,status:'served'},{id:'fixture-b',mess_id:siteB,status:'served'}]});
    const res=await invoke('/orders',null);expect(res.body.map(row=>row.allowed_transitions)).toEqual([[],['billed','paid']]);
});
