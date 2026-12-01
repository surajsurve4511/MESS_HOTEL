/** Actual acceptance handlers against a synthetic transaction boundary. Codex, 2026-10-12. */
import { beforeEach, expect, it, vi } from 'vitest';
const state=vi.hoisted(()=>({db:{from:vi.fn(),rpc:vi.fn()},tables:{},writes:[],transition:vi.fn()}));
vi.mock('../platform/data/supabase.js',()=>({default:state.db}));
vi.mock('../platform/observability/logger.js',()=>({logger:{info:vi.fn(),warn:vi.fn(),error:vi.fn()},events:{},trackEvent:vi.fn()}));
vi.mock('../lib/orderStateMachine.js',async original=>({...await original(),updateOrderStatus:state.transition}));
import router from '../products/restaurant/staff.routes.js';
const org='10000000-0000-4000-8000-000000000001',actor='20000000-0000-4000-8000-000000000001';
const site='30000000-0000-4000-8000-000000000001',order='40000000-0000-4000-8000-000000000001';
const requestId='60000000-0000-4000-8000-000000000001';
const item={dishId:'50000000-0000-4000-8000-000000000001',quantity:2};
const accepted={order_id:order,order_number:'ORD-1012-10000',kot_number:123,deduplicated:false,request_id:requestId};
function query(table){
 const predicates=[];const q={select:()=>q};
 q.eq=(column,value)=>{predicates.push(row=>row[column]===value);return q;};
 q.in=(column,values)=>{predicates.push(row=>values.includes(row[column]));return q;};
 for(const operation of ['insert','update','delete'])q[operation]=()=>{state.writes.push([table,operation]);throw Error('Acceptance escaped its transaction');};
 const data=single=>{const rows=(state.tables[table]??[]).filter(row=>predicates.every(predicate=>predicate(row)));return {data:single?rows[0]??null:rows,error:null};};
 q.single=q.maybeSingle=()=>Promise.resolve(data(true));q.then=(a,b)=>Promise.resolve(data(false)).then(a,b);return q;
}
async function invoke(path='/orders',method='post',body={messId:site,requestId,orderType:'takeaway',items:[item]}){
 const req={user:{id:actor,org_id:org},params:['/orders','/orders/request/cancel'].includes(path)?{}:{id:order},query:{},body};
 const res={statusCode:200,set(){return this;},status(code){this.statusCode=code;return this;},json(value){this.body=value;return this;}};
 const route=router.stack.find(layer=>layer.route?.path===path&&layer.route.methods[method]).route;
 for(const layer of route.stack){let next=false;await layer.handle(req,res,()=>{next=true;});if(!next)break;}return res;
}
beforeEach(()=>{
 state.tables={organizations:[{id:org,owner_id:actor}],messes:[{id:site,org_id:org}],restaurant_orders:[{id:order,mess_id:site,status:'pending',payment_status:'unpaid'}]};
 state.writes=[];state.db.from.mockReset().mockImplementation(query);state.db.rpc.mockReset().mockResolvedValue({data:accepted,error:null});state.transition.mockReset();
});
it('staff creation delegates one complete request and persisted actor to its atomic RPC',async()=>{
 const res=await invoke('/orders','post',{messId:site,requestId,orderType:'takeaway',items:[item],actor:'forged',status:'paid',subtotal:0});
 expect(res.statusCode).toBe(201);expect(res.body).toMatchObject({order:{id:order,orderNumber:accepted.order_number},kotNumber:123});
 expect(state.db.rpc).toHaveBeenCalledExactlyOnceWith('restaurant_create_staff_order',{p_mess:site,p_actor:actor,p_request:expect.objectContaining({requestId,orderType:'takeaway',items:[item]})});
 expect(state.db.rpc.mock.calls[0][1].p_request).not.toHaveProperty('subtotal');expect(state.writes).toEqual([]);
});
it('confirmation dispatches through one actor- and location-bound transaction',async()=>{
 const res=await invoke('/orders/:id/confirm','put',{messId:'forged',actor:'forged'});
 expect(res.statusCode).toBe(200);expect(res.body).toMatchObject({orderId:order,kotNumber:123,alreadyConfirmed:false});
 expect(state.db.rpc).toHaveBeenCalledExactlyOnceWith('restaurant_confirm_order',{p_order:order,p_mess:site,p_actor:actor});
 expect(state.transition).not.toHaveBeenCalled();expect(state.writes).toEqual([]);
});
it.each([{...accepted,order_id:''},{...accepted,order_id:'malformed'},{...accepted,order_number:''},{...accepted,kot_number:1.5}])('unverified creation result %j cannot report accepted food',async data=>{
 state.db.rpc.mockResolvedValue({data});expect((await invoke()).statusCode).toBe(503);expect(state.writes).toEqual([]);
});
it('confirmed retry reports success only when SQL verifies the prior dispatch',async()=>{
 state.db.rpc.mockResolvedValue({data:{...accepted,deduplicated:true}});
 expect((await invoke('/orders/:id/confirm','put',{})).body).toMatchObject({alreadyConfirmed:true,kotNumber:123});
});
it.each([['/orders','post'],['/orders/:id/confirm','put']])('%s has no legacy fallback when the transaction is not installed',async(path,method)=>{
 state.db.rpc.mockResolvedValue({data:null,error:{code:'PGRST202',message:'private schema detail'}});
 const res=await invoke(path,method);expect(res.statusCode).toBe(503);expect(res.body.error).not.toContain('private');
 expect(state.db.rpc).toHaveBeenCalledTimes(1);expect(state.writes).toEqual([]);expect(state.transition).not.toHaveBeenCalled();
});
it.each(['TABLE_HAS_ORDER','TABLE_UNAVAILABLE','TABLE_MISMATCH','ORDER_CONFIRM_CLOSED','ORDER_DISPATCH_INCOMPLETE'])('business conflict %s cannot report accepted food',async message=>{
 state.db.rpc.mockResolvedValue({data:null,error:{message}});
 const res=await invoke('/orders/:id/confirm','put',{});expect(res.statusCode).toBe(409);expect(res.body.code).toBe(message);
 expect(state.writes).toEqual([]);expect(state.transition).not.toHaveBeenCalled();
});
it('a kitchen or audit failure returns failure without trying separate writes',async()=>{
 state.db.rpc.mockResolvedValue({data:null,error:{code:'23514',message:'private constraint fixture'}});
 const res=await invoke('/orders/:id/confirm','put',{});expect(res.statusCode).toBe(500);expect(res.body).toEqual({error:'Failed to confirm order'});
 expect(state.writes).toEqual([]);expect(state.transition).not.toHaveBeenCalled();
});
it.each([null,{...accepted,kot_number:null},{...accepted,order_id:'different'},{...accepted,deduplicated:null}])('incomplete confirmation result %j is not accepted',async data=>{
 state.db.rpc.mockResolvedValue({data,error:null});expect((await invoke('/orders/:id/confirm','put',{})).statusCode).toBe(503);
});
it.each(['INVALID_QUANTITY','INVALID_ORDER_TYPE','INVALID_COVERS'])('invalid transaction input %s maps to safe client error',async message=>{
 state.db.rpc.mockResolvedValue({data:null,error:{message}});expect((await invoke()).statusCode).toBe(400);
});
it('permission revoked between HTTP guard and database transaction cannot accept an order',async()=>{
 state.db.rpc.mockResolvedValue({data:null,error:{message:'RESTAURANT_ACTION_DENIED'}});expect((await invoke()).statusCode).toBe(403);
});
it('generic status update cannot bypass confirmation and omit kitchen dispatch',async()=>{
 const res=await invoke('/orders/:id/status','put',{status:'confirmed'});expect(res.statusCode).toBe(400);expect(res.body.code).toBe('CONFIRMATION_REQUIRED');
 expect(state.db.rpc).not.toHaveBeenCalled();expect(state.transition).not.toHaveBeenCalled();expect(state.writes).toEqual([]);
});

it.each([undefined,null,'',{},'not-a-uuid'])('creation rejects missing or malformed request identity %j before database access',async key=>{
 const res=await invoke('/orders','post',{messId:site,requestId:key,orderType:'takeaway',items:[item]});
 expect(res.statusCode).toBe(400);expect(state.db.from).not.toHaveBeenCalled();expect(state.db.rpc).not.toHaveBeenCalled();
});
it('verified replay returns the original receipt as recovered, not a new creation',async()=>{
 state.db.rpc.mockResolvedValue({data:{...accepted,deduplicated:true}});
 const res=await invoke();expect(res.statusCode).toBe(200);expect(res.body).toMatchObject({requestId,deduplicated:true,order:{id:order},message:'Existing order recovered'});
 expect(state.writes).toEqual([]);
});
it.each([{...accepted,request_id:undefined},{...accepted,request_id:order},{...accepted,deduplicated:undefined}])('unbound receipt %j never clears an uncertain client request',async data=>{
 state.db.rpc.mockResolvedValue({data});const res=await invoke();expect(res.statusCode).toBe(503);expect(res.body).not.toHaveProperty('outcome');
});
it.each(['STAFF_ORDER_REQUEST_CONFLICT','STAFF_ORDER_REQUEST_REVIEW_REQUIRED','STAFF_ORDER_REQUEST_CANCELED'])('%s returns conflict without asserting the draft may be discarded',async message=>{
 state.db.rpc.mockResolvedValue({error:{message}});const res=await invoke();expect(res.statusCode).toBe(409);expect(res.body.code).toBe(message);expect(res.body).not.toHaveProperty('outcome');
});
const cancel=()=>invoke('/orders/request/cancel','post',{messId:site,requestId});
it('cancellation binds the persisted actor and selected location to the original request',async()=>{
 state.db.rpc.mockResolvedValue({data:{request_id:requestId,canceled:true}});
 const res=await cancel();expect(res.statusCode).toBe(200);expect(res.body).toEqual({requestId,canceled:true});
 expect(state.db.rpc).toHaveBeenCalledExactlyOnceWith('restaurant_cancel_staff_order_request',{p_mess:site,p_actor:actor,p_request:requestId});expect(state.writes).toEqual([]);
});
it('an already accepted request returns its verified receipt instead of claiming to cancel food',async()=>{
 state.db.rpc.mockResolvedValue({data:{...accepted,deduplicated:true,canceled:false}});
 const res=await cancel();expect(res.statusCode).toBe(200);expect(res.body).toMatchObject({requestId,canceled:false,receipt:{requestId,deduplicated:true,order:{id:order}}});
});
it.each([null,{}, {request_id:order,canceled:true},{request_id:requestId,canceled:'true'},{...accepted,canceled:false},{...accepted,deduplicated:true,canceled:false,order_id:'bad'}])('unverified cancellation %j does not permit forgetting a request',async data=>{
 state.db.rpc.mockResolvedValue({data});expect((await cancel()).statusCode).toBe(503);
});
it.each(['private connection error','STAFF_ORDER_REQUEST_REVIEW_REQUIRED','RESTAURANT_ACTION_DENIED'])('cancellation failure %s cannot report canceled',async message=>{
 state.db.rpc.mockResolvedValue({error:{message}});const res=await cancel();expect(res.statusCode).toBeGreaterThanOrEqual(400);expect(res.body).not.toHaveProperty('canceled');expect(JSON.stringify(res.body)).not.toContain('private');
});
it('cancellation cannot borrow authority from a different location',async()=>{
 state.tables.organizations[0].owner_id='different-owner';state.tables.user_mess_roles=[];
 expect((await cancel()).statusCode).toBe(403);expect(state.db.rpc).not.toHaveBeenCalled();
});
