/** Fixed-pilot HTTP scope and durable recovery. Codex, 2026-10-16. */
import {beforeEach,expect,it,vi} from 'vitest';
const f=vi.hoisted(()=>({rpc:vi.fn(),warn:vi.fn(),error:vi.fn()}));
vi.mock('../platform/data/supabase.js',()=>({default:{rpc:f.rpc}}));
vi.mock('../platform/observability/logger.js',()=>({logger:{warn:f.warn,error:f.error}}));
import sessions from '../products/mess/sessions.routes.js';
import statements from '../products/mess/statements.routes.js';
import {locationArchive} from '../platform/locations/locationArchive.js';
import {drainPaymentInbox} from '../platform/subscriptions/webhookWorker.js';
const id='10000000-0000-4000-8000-000000000001',other='20000000-0000-4000-8000-000000000002';
const input={messId:id,sessionId:id,subscriberId:other,key:id};
const response=()=>({statusCode:200,status(code){this.statusCode=code;return this},json(body){this.body=body;return this},set(){return this}});
/** Run validators and handlers without a network listener. */
async function invoke(router,path,body=input,method='post',query={}) {
 const req={user:{id:'actor',org_id:'org'},body,params:{id:other},query};const res=response();
 for(const layer of router.stack.find(l=>l.route?.path===path&&l.route.methods[method]).route.stack){let next=false;await layer.handle(req,res,()=>{next=true});if(!next)break}return res;
}
beforeEach(()=>{vi.clearAllMocks();f.rpc.mockResolvedValue({data:{id,sessionId:id,subscriberId:other,key:id,late:false,lateReason:null,replayed:false,alreadyRedeemed:false,redeemedAt:'2026-10-16T12:00:00Z'},error:null})});
it('derives redemption organization and actor from authenticated identity',async()=>{
 expect((await invoke(sessions,'/redemptions')).statusCode).toBe(200);
 expect(f.rpc).toHaveBeenCalledWith('redeem_fixed_member_meal',{p_org:'org',p_actor:'actor',p_mess:id,p_session:id,p_subscriber:other,p_key:id,p_late_reason:null});
});
it('rejects forged identity and malformed scans before persistence',async()=>{
 expect((await invoke(sessions,'/redemptions',{...input,actor:'forged'})).statusCode).toBe(400);
 expect((await invoke(sessions,'/redemptions',{...input,subscriberId:'bad'})).statusCode).toBe(400);expect(f.rpc).not.toHaveBeenCalled();
});
it.each(['SESSION_WINDOW_CLOSED','FIXED_ENTITLEMENT_REQUIRED','IDEMPOTENCY_CONFLICT','EXISTING_ATTENDANCE_REVIEW_REQUIRED'])('rejects %s',async(code)=>{
 f.rpc.mockResolvedValue({error:{message:code}});expect((await invoke(sessions,'/redemptions')).statusCode).toBe(409);
});
it('outage never reports a successful redemption',async()=>{f.rpc.mockRejectedValue(Error('private'));const res=await invoke(sessions,'/redemptions');expect(res.statusCode).toBe(503);expect(JSON.stringify(res.body)).not.toContain('private')});
it('statement denies unauthorized readers and fails closed on ledger outage',async()=>{
 f.rpc.mockResolvedValue({error:{message:'REFUND_ACCESS_DENIED'}});expect((await invoke(statements,'/:id/statement',{},'get',{page:'1'})).statusCode).toBe(403);
 f.rpc.mockRejectedValue(Error('private'));expect((await invoke(statements,'/:id/statement',{},'get',{page:'1'})).statusCode).toBe(503);
});
it('archive rejects unresolved obligations',async()=>{
 f.rpc.mockResolvedValue({error:{message:'ARCHIVE_OBLIGATIONS_REMAIN'}});const res=response();await locationArchive({user:{id:'actor',org_id:'org'},params:{id},body:{key:id,reason:'Close location'}},res);expect(res.statusCode).toBe(409);
});
it('replays a persisted event with its lease into atomic completion',async()=>{
 f.rpc.mockResolvedValueOnce({data:[{id,lease_token:other,raw_payload:'{"event":"test"}',attempts:2}]}).mockResolvedValueOnce({error:null});const verify=vi.fn().mockResolvedValue({status:'active'});
 await drainPaymentInbox(verify);expect(verify).toHaveBeenCalledWith({event:'test'});expect(f.rpc).toHaveBeenLastCalledWith('complete_payment_webhook',{p_id:id,p_lease:other,p_verified:{status:'active'}});
});
it('provider failure schedules retry and emits only a redacted alert',async()=>{
 f.rpc.mockResolvedValueOnce({data:[{id,lease_token:other,raw_payload:'{}',attempts:3}]}).mockResolvedValueOnce({error:null});
 await drainPaymentInbox(async()=>{throw Error('secret payload')});expect(f.rpc).toHaveBeenLastCalledWith('fail_payment_webhook',{p_id:id,p_lease:other});expect(f.error).toHaveBeenCalled();expect(JSON.stringify(f.error.mock.calls)).not.toContain('secret payload');
});

it('returns committed schema drift with a warning and rejects differently scoped receipts',async()=>{
 f.rpc.mockResolvedValueOnce({data:{ok:true},error:null});const res=await invoke(sessions,'/redemptions');expect(res.statusCode).toBe(200);expect(res.body.warning).toBe('COMMITTED_RECEIPT_SCHEMA_MISMATCH');expect(f.error).toHaveBeenCalledWith(expect.objectContaining({priority:'critical'}),expect.any(String));
 f.rpc.mockResolvedValueOnce({data:{id,sessionId:id,subscriberId:id,key:id,late:false,lateReason:null,replayed:false,alreadyRedeemed:false,redeemedAt:'2026-10-16T12:00:00Z'},error:null});
 expect((await invoke(sessions,'/redemptions')).statusCode).toBe(503);
});

it('orders a subscription chronologically while processing other subscriptions in parallel',async()=>{
 const row=(id,subscription,time)=>({id,lease_token:other,created_at:'2026-10-16T12:00:00Z',raw_payload:JSON.stringify({created_at:time,payload:{subscription:{entity:{id:subscription}}}})});
 f.rpc.mockResolvedValueOnce({data:[row('late','a',2),row('early','a',1),row('parallel','b',3)]}).mockResolvedValue({error:null});
 const order=[];let release;const gate=new Promise(resolve=>{release=resolve});
 const verify=async event=>{order.push(event.created_at);if(event.created_at===1)await gate;if(event.created_at===3)release();return null};
 expect(await drainPaymentInbox(verify)).toBe(true);expect(order).toEqual([1,3,2]);
});

it('returns committed refund schema drift with a critical alert',async()=>{
 const {transitionRefund}=await import('../products/mess/refunds.js');
 f.rpc.mockResolvedValue({data:{receiptId:id},error:null});const res=response();
 await transitionRefund({user:{id:'actor',org_id:'org'},body:{action:'request'}},res);
 expect(res.statusCode).toBe(200);expect(res.body.data).toEqual({receiptId:id});expect(res.body.warning).toBe('COMMITTED_RECEIPT_SCHEMA_MISMATCH');
 expect(f.error).toHaveBeenCalledWith(expect.objectContaining({priority:'critical',operation:'transition_member_refund'}),expect.any(String));
});
