/** Business journey regressions; synthetic persistence, real handlers. Codex, 2026-10-09. */

import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ db:{from:vi.fn(),rpc:vi.fn()}, tables:{}, fail:null }));
vi.mock('../platform/data/supabase.js',()=>({default:state.db}));
vi.mock('../platform/observability/logger.js',()=>({logger:{info:vi.fn(),warn:vi.fn(),error:vi.fn()},events:{},trackEvent:vi.fn()}));
vi.mock('../lib/session.js',()=>({verifySessionToken:()=>({sessionId:'60000000-0000-4000-8000-000000000001',tableId:'70000000-0000-4000-8000-000000000001',messId:'30000000-0000-4000-8000-000000000001'})}));
vi.mock('../platform/subscriptions/products.js',()=>({
  verifyPublicLocationProduct:async()=>true,
  requireProductOwner:(req,res,next)=>next(),
  requireProduct:()=>(req,res,next)=>next(),
}));
import staff from '../products/restaurant/staff.routes.js';
import billing from '../products/mess/billing.routes.js';
import guest from '../products/restaurant/guestOrders.routes.js';
import {updateOrderStatus} from '../lib/orderStateMachine.js';
const org='10000000-0000-4000-8000-000000000001',actor='20000000-0000-4000-8000-000000000001',site='30000000-0000-4000-8000-000000000001',oid='40000000-0000-4000-8000-000000000001',dish='50000000-0000-4000-8000-000000000001',sid='60000000-0000-4000-8000-000000000001',table='70000000-0000-4000-8000-000000000001',kot='80000000-0000-4000-8000-000000000001';
// In-memory persistence boundary. Actual route middleware, handlers and state machine execute.
function query(name){
 const filters=[]; let op='read',payload;
 const q={};
 q.select=q.order=q.limit=()=>q;
 for(const key of ['eq','neq','in','gte','lte','lt','gt'])q[key]=(column,value)=>{filters.push(r=>key==='eq'?r[column]===value:key==='neq'?r[column]!==value:key==='in'?value.includes(r[column]):key==='gte'?r[column]>=value:key==='lte'?r[column]<=value:key==='gt'?r[column]>value:r[column]<value);return q;};
 q.update=value=>{op='update';payload=value;return q;};
 q.insert=value=>{op='insert';payload=value;return q;};
 const execute=(single=false)=>{
  if(state.fail?.table===name && state.fail.op===op)return {data:null,error:{code:'XX000',message:'Synthetic storage failure'}};
  const rows=state.tables[name]??(state.tables[name]=[]);
  let found=rows.filter(r=>filters.every(fn=>fn(r)));
  if(op==='insert'){found=(Array.isArray(payload)?payload:[payload]).map(r=>({...r}));rows.push(...found);}
  if(op==='update')found.forEach(r=>Object.assign(r,payload));
  return {data:single?(found[0]?{...found[0]}:null):found.map(r=>({...r})),error:null,count:found.length};
 };
 q.single=q.maybeSingle=()=>Promise.resolve(execute(true));
 q.then=(a,b)=>Promise.resolve(execute()).then(a,b);return q;
}
async function invoke(router,path,method,body={},id=oid,query={messId:site}){
 const req={user:{id:actor,org_id:org},params:{id,orderId:oid},query,body,headers:{authorization:'Bearer synthetic'}};
 const res={statusCode:200,set(){return this;},status(n){this.statusCode=n;return this;},json(body){this.body=body;return this;}};
 const route=router.stack.find(l=>l.route?.path===path&&l.route.methods[method]).route;
 for(const layer of route.stack){let proceed=false;await layer.handle(req,res,()=>{proceed=true;});if(!proceed)break;}
 return res;
}
beforeEach(()=>{
 state.fail=null;state.db.rpc.mockReset();state.db.from.mockImplementation(query);
 state.tables={organizations:[{id:org,owner_id:actor}],messes:[{id:site,org_id:org}],
 restaurant_orders:[{id:oid,mess_id:site,status:'paid',payment_status:'paid',payment_method:'card',subtotal:100,tax_amount:5,total_amount:105,table_id:null,session_id:sid}],
 dishes:[{id:dish,org_id:org,name:'Fixture dish',est_cost_per_portion:20}],
 restaurant_tables:[{id:table,mess_id:site,status:'occupied',current_order_id:'new-party-order'}],
 table_sessions:[{id:sid,mess_id:site,table_id:table,is_active:true,expires_at:new Date(Date.now()+3600000).toISOString()}],
 kitchen_order_tickets:[],restaurant_order_items:[],invoices:[],subscriber_attendance:[],subscribers:[]};
});
it('rejected repeat payment preserves the settled payment method',async()=>{
 const res=await invoke(staff,'/orders/:id/payment','put',{method:'cash',expectedTotal:105});
 expect(res.statusCode).toBe(422);expect(state.tables.restaurant_orders[0]).toMatchObject({status:'paid',payment_method:'card'});
});
it('completing an old paid order preserves the newer table occupant and session',async()=>{
 state.tables.restaurant_orders[0].table_id=table;
 state.tables.restaurant_orders[0].session_id='old-session';
 const result=await updateOrderStatus(oid,'completed',{permissions:{'*':true},expectedMessId:site,changedBy:actor});
 expect(result.success).toBe(true);expect(state.tables.restaurant_tables[0]).toMatchObject({current_order_id:'new-party-order',status:'occupied'});
 expect(state.tables.table_sessions[0].is_active).toBe(true);
});
it('settled orders cannot gain food or change totals',async()=>{
 const res=await invoke(staff,'/orders/:id/add-items','put',{items:[{dishId:dish,quantity:1}]});
 expect(res.statusCode).toBe(409);expect(state.tables.restaurant_orders[0]).toMatchObject({subtotal:100,total_amount:105,status:'paid',payment_status:'paid'});
 expect(state.tables.kitchen_order_tickets).toHaveLength(0);expect(state.db.rpc).not.toHaveBeenCalled();
});
it('active filter includes preparing orders',async()=>{
 state.tables.restaurant_orders[0].status='preparing';
 const res=await invoke(staff,'/orders','get',{},oid,{messId:site,status:'active'});
 expect(res.statusCode).toBe(200);expect(res.body).toHaveLength(1);
 const all=await invoke(staff,'/orders','get');expect(all.body).toHaveLength(1);
});
it('invoice insert failure cannot report success',async()=>{
 state.tables.subscribers=[{id:'member',mess_id:site,billing_mode:'legacy',status:'active',subscription_plans:{price_monthly:3000}}];
 state.db.rpc.mockResolvedValue({data:null,error:{message:'Synthetic invoice write failure'}});
 const res=await invoke(billing,'/generate','post',{messId:site,month:'2026-10'});
 expect(res.statusCode).toBe(503);expect(state.tables.invoices).toEqual([]);
});
it('failed attendance lookup cannot create a zero-value per-meal invoice',async()=>{
 state.tables.subscribers=[{id:'member',mess_id:site,billing_mode:'legacy',status:'active',subscription_plans:{price_per_meal:100}}];
 state.tables.subscriber_attendance=[{subscriber_id:'member',date:'2026-10-02',status:'present'}];
 state.db.rpc.mockResolvedValue({data:null,error:{message:'LEGACY_ATTENDANCE_REVIEW_REQUIRED'}});
 const res=await invoke(billing,'/generate','post',{messId:site,month:'2026-10'});
 expect(res.statusCode).toBe(409);expect(state.tables.invoices).toEqual([]);
});
it('voided orders cannot resume kitchen work',async()=>{
 state.tables.restaurant_orders[0].status='voided';
 state.tables.kitchen_order_tickets=[{id:kot,mess_id:site,order_id:oid,status:'cancelled'}];
 const res=await invoke(staff,'/kot/:id/status','put',{status:'preparing'},kot);
 expect(res.statusCode).toBe(409);expect(state.tables.kitchen_order_tickets[0].status).toBe('cancelled');expect(state.tables.restaurant_orders[0].status).toBe('voided');
});
it('settled guests retain scoped tracking and feedback until original expiry',async()=>{
 Object.assign(state.tables.restaurant_orders[0],{status:'served',table_id:table});
 const result=await updateOrderStatus(oid,'paid',{permissions:{'*':true},expectedMessId:site,changedBy:actor,payment:{method:'cash',expectedTotal:105}});expect(result.success).toBe(true);
 for(const [path,method,body] of [['/order/:orderId/status','get',{}],['/feedback','post',{orderId:oid,rating:5}]]){
  const res=await invoke(guest,path,method,body);expect(res.statusCode).toBe(200);
 }
});

it.each(['pending','billed','paid','completed','cancelled','rejected','voided'])('adding items to %s never writes',async status=>{
 state.tables.restaurant_orders[0].status=status;
 const res=await invoke(staff,'/orders/:id/add-items','put',{items:[{dishId:dish,quantity:1}]});
 expect(res.statusCode).toBe(409);expect(state.db.rpc).not.toHaveBeenCalled();expect(state.tables.restaurant_order_items).toEqual([]);
});
it('successful payment commits tender/status together and accepts an explicit zero tip',async()=>{
 Object.assign(state.tables.restaurant_orders[0],{status:'served',payment_status:'unpaid',tip_amount:15});
 const res=await invoke(staff,'/orders/:id/payment','put',{method:'upi',tipAmount:0,expectedTotal:105});
 expect(res.statusCode).toBe(200);expect(state.tables.restaurant_orders[0]).toMatchObject({status:'paid',payment_status:'paid',payment_method:'upi',tip_amount:0});
});
it('failed payment write preserves both status and tender',async()=>{
 Object.assign(state.tables.restaurant_orders[0],{status:'served',payment_status:'unpaid'});state.fail={table:'restaurant_orders',op:'update'};
 const res=await invoke(staff,'/orders/:id/payment','put',{method:'cash',expectedTotal:105});
 expect(res.statusCode).toBe(422);expect(state.tables.restaurant_orders[0]).toMatchObject({status:'served',payment_method:'card'});
});
it.each([{}, {closure_reason:'revoked'}, {closure_reason:'settled',expires_at:new Date(0).toISOString()}])('closed/expired capability %j cannot retain guest access',async patch=>{
 Object.assign(state.tables.table_sessions[0],{is_active:false,closed_at:new Date().toISOString()},patch);
 state.tables.restaurant_orders[0].table_id=table;
 expect((await invoke(guest,'/order/:orderId/status','get')).statusCode).toBe(401);
});
it.each(['preparing','served','voided'])('settled capability cannot read unsettled/voided order %s',async status=>{
 Object.assign(state.tables.table_sessions[0],{is_active:false,closed_at:new Date().toISOString(),closure_reason:'settled'});
 Object.assign(state.tables.restaurant_orders[0],{status,table_id:table});
 expect((await invoke(guest,'/order/:orderId/status','get')).statusCode).toBe(404);
});
it('settled capability cannot create another order',async()=>{
 const {requireGuestSession}=await import('../products/restaurant/guestSession.js');
 Object.assign(state.tables.table_sessions[0],{is_active:false,closed_at:new Date().toISOString(),closure_reason:'settled'});
 const next=vi.fn();const res={status:vi.fn().mockReturnThis(),json:vi.fn()};
 await requireGuestSession(state.db,{ordering:true})({headers:{authorization:'Bearer synthetic'}},res,next);
 expect(res.status).toHaveBeenCalledWith(401);expect(next).not.toHaveBeenCalled();
});
it('failed member scan cannot manufacture a generated invoice',async()=>{
 state.tables.subscribers=[{id:'member',mess_id:site,billing_mode:'legacy',status:'active',subscription_plans:{price_monthly:3000}}];
 state.fail={table:'subscribers',op:'read'};expect((await invoke(billing,'/generate','post',{messId:site,month:'2026-10'})).statusCode).toBe(503);expect(state.tables.invoices).toEqual([]);expect(state.db.rpc).not.toHaveBeenCalled();
});

it('cashier must refresh a bill changed since opening the payment dialog',async()=>{
 Object.assign(state.tables.restaurant_orders[0],{status:'served',payment_status:'unpaid',total_amount:126});
 const res=await invoke(staff,'/orders/:id/payment','put',{method:'cash',expectedTotal:105});
 expect(res.statusCode).toBe(422);expect(res.body.error).toBe('ORDER_TOTAL_CHANGED');
 expect(state.tables.restaurant_orders[0]).toMatchObject({status:'served',payment_method:'card',total_amount:126});
});

it('status-only settlement cannot close the seating or mark an unpaid bill paid',async()=>{
 Object.assign(state.tables.restaurant_orders[0],{status:'served',payment_status:'unpaid',table_id:table});
 const res=await invoke(staff,'/orders/:id/status','put',{status:'paid'});
 expect(res.statusCode).toBe(400);expect(res.body.code).toBe('PAYMENT_REQUIRED');
 expect(state.tables.restaurant_orders[0]).toMatchObject({status:'served',payment_status:'unpaid'});
 expect(state.tables.table_sessions[0].is_active).toBe(true);
 const result=await updateOrderStatus(oid,'paid',{permissions:{'*':true},expectedMessId:site});
 expect(result).toMatchObject({success:false,error:'INVALID_PAYMENT'});
});
it.each([{}, {method:'cash'}, {expectedTotal:105}, {method:'cash',expectedTotal:105,splits:[{method:'cash',amount:104.99}]}, {method:'cash',expectedTotal:105,splits:[{method:'cash',amount:105.01}]}])('unverified or unreconciled tender %j cannot settle the bill',async payment=>{
 Object.assign(state.tables.restaurant_orders[0],{status:'served',payment_status:'unpaid',table_id:table});
 expect((await invoke(staff,'/orders/:id/payment','put',payment)).statusCode).toBe(400);
 expect(state.tables.restaurant_orders[0].status).toBe('served');expect(state.tables.table_sessions[0].is_active).toBe(true);
});
it('split payments include the tip and reconcile in cents despite decimal addition',async()=>{
 Object.assign(state.tables.restaurant_orders[0],{status:'served',payment_status:'unpaid',total_amount:0.3});
 const payment={method:'cash',expectedTotal:0.3,tipAmount:0.1,splits:[{method:'cash',amount:0.1},{method:'upi',amount:0.3}]};
 expect((await invoke(staff,'/orders/:id/payment','put',payment)).statusCode).toBe(200);
 expect(state.tables.restaurant_orders[0]).toMatchObject({status:'paid',total_amount:0.3,tip_amount:0.1,payment_splits:payment.splits});
 expect((await invoke(staff,'/orders/:id/payment','put',{...payment,method:'upi'})).statusCode).toBe(422);
 expect(state.tables.restaurant_orders[0].payment_method).toBe('cash');
});
it('split tender covering only food cannot settle an additional tip',async()=>{
 Object.assign(state.tables.restaurant_orders[0],{status:'served',payment_status:'unpaid'});
 expect((await invoke(staff,'/orders/:id/payment','put',{method:'cash',expectedTotal:105,tipAmount:10,splits:[{method:'cash',amount:105}]})).statusCode).toBe(400);
 expect(state.tables.restaurant_orders[0].status).toBe('served');
});
it('a single tender cannot contradict the recorded payment method',async()=>{
 Object.assign(state.tables.restaurant_orders[0],{status:'served',payment_status:'unpaid'});
 expect((await invoke(staff,'/orders/:id/payment','put',{method:'cash',expectedTotal:105,splits:[{method:'upi',amount:105}]})).statusCode).toBe(400);
 expect(state.tables.restaurant_orders[0]).toMatchObject({status:'served',payment_status:'unpaid'});
});
