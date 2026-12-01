/** Receipt API and location-denial tests with no network. Codex, 2026-10-03. */
import {beforeEach,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({db:{from:vi.fn(),rpc:vi.fn()},replies:[],queries:[]}));
vi.mock('../platform/data/supabase.js',()=>({default:state.db}));
vi.mock('../platform/observability/logger.js',()=>({logger:{warn:vi.fn(),error:vi.fn()}}));
import {recordCollection,invoiceBalance,collectionInput} from '../products/mess/collections.js';
import {requireMessAccess,getScopedMessIds} from '../lib/authz.js';
import {requireServiceLocation} from '../products/room-service/locationScope.js';
import attendanceRouter from '../products/mess/attendance.routes.js';
const org='10000000-0000-4000-8000-000000000001',site='20000000-0000-4000-8000-000000000001';
const invoice='30000000-0000-4000-8000-000000000001',key='40000000-0000-4000-8000-000000000001';
const input={invoiceId:invoice,key,amountPaise:1000,method:'cash',reference:null};
const receipt={invoiceId:invoice,key,amountPaise:1000,paymentId:site,totalPaidPaise:1000,invoiceAmountPaise:3000,remainingPaise:2000,status:'partial',evidence:'staff_recorded',replayed:false};
const context=()=>({req:{body:{...input},query:{},user:{id:'actor',org_id:org}},res:{statusCode:200,status(code){this.statusCode=code;return this},json(body){this.body=body;return this}}});
const grant=(location=site,name='manager',permissions={})=>({mess_id:location,roles:{org_id:org,name,permissions}});
beforeEach(()=>{
    state.queries.length=0;state.replies.length=0;state.db.rpc.mockReset();
    state.db.from.mockReset().mockImplementation(table=>{const entry={table,filters:[]};state.queries.push(entry);const builder={};
        for(const method of ['select','eq','in','insert','update','or'])builder[method]=(...args)=>{entry.filters.push([method,...args]);return builder};
        const result=()=>{if(!state.replies.length)throw Error('Unexpected query');return state.replies.shift()};
        builder.single=builder.maybeSingle=()=>Promise.resolve(result());builder.then=(a,b)=>Promise.resolve(result()).then(a,b);return builder;
    });
});
it('uses authenticated actor/business, exact paise and stable key in the transaction',async()=>{
    const {req,res}=context();state.db.rpc.mockResolvedValue({data:receipt});await recordCollection(req,res);
    expect(res.body.data).toMatchObject(receipt);expect(state.db.rpc).toHaveBeenCalledWith('record_member_collection',{p_org:org,p_actor:'actor',p_invoice:invoice,p_key:key,p_amount_paise:1000,p_method:'cash',p_reference:null});expect(state.db.from).not.toHaveBeenCalled();
});
it.each([{amountPaise:1.1},{amountPaise:0},{amountPaise:1000000001},{actor:'attacker'},{method:'upi',reference:null}])('rejects invalid request %j before persistence',patch=>{
    expect(collectionInput.body.safeParse({...input,...patch}).success).toBe(false);
});
it.each([undefined,{...receipt,remainingPaise:1},{...receipt,key:invoice},{...receipt,invoiceId:key}])('unverified reply %j is ambiguous, never recorded success',async data=>{
    const {req,res}=context();state.db.rpc.mockResolvedValue({data});await recordCollection(req,res);expect(res.statusCode).toBe(503);expect(res.body).not.toHaveProperty('outcome');
});
it('a database rollback for excess amount can safely unlock the form',async()=>{
    const {req,res}=context();state.db.rpc.mockResolvedValue({error:{message:'AMOUNT_EXCEEDS_BALANCE'}});await recordCollection(req,res);expect(res.statusCode).toBe(409);expect(res.body.outcome).toBe('not_recorded');
});
it.each(['IDEMPOTENCY_CONFLICT','COLLECTION_ACCESS_DENIED','PRODUCT_INACTIVE','unexpected private error'])('does not treat %s as proof a previous attempt was not recorded',async message=>{
    const {req,res}=context();state.db.rpc.mockResolvedValue({error:{message}});await recordCollection(req,res);expect(res.statusCode).toBeGreaterThanOrEqual(400);expect(res.body).not.toHaveProperty('outcome');expect(res.body.error).not.toContain('private');
});
it('partial receipts produce true remaining balance',()=>{
    expect(invoiceBalance({amount_due:'3000.00',payments:[{amount:'1000.01'},{amount:'0.99'}]})).toMatchObject({billedPaise:300000,paidPaise:100100,remainingPaise:199900,balanceReviewRequired:false});
});
it.each([{amount_due:null},{amount_due:1,payments:[{amount:2}]},{amount_due:2,payments:[{amount:-1}]}])('legacy inconsistent balance %j requires review',invoice=>{expect(invoiceBalance(invoice).balanceReviewRequired).toBe(true)});
it('denies an unassigned location before its operational data is read',async()=>{
    state.replies.push({data:{id:site,org_id:org}},{data:{owner_id:'owner'}},{data:[grant('other')]});const {req,res}=context();expect(await requireMessAccess(req,res,site)).toBeNull();expect(res.statusCode).toBe(403);
});
it('cannot borrow a manager role or action permission from another location',async()=>{
    for(const policy of [null,'orders:TransitionBilling']) {
        state.replies.push({data:{id:site,org_id:org}},{data:{owner_id:'owner'}},{data:[grant('other','manager',{'orders:*':true}),grant(site,'chef',{'orders:TransitionKitchen':true})]});
        const {req,res}=context();req.requiredLocationPolicy=policy;expect(await requireMessAccess(req,res,site,policy?undefined:['admin','manager'])).toBeNull();expect(res.statusCode).toBe(403);
    }
});
it('owner authority is persisted, not inferred from a role label',async()=>{
    state.replies.push({data:{id:site,org_id:org}},{data:{owner_id:'actor'}});const {req,res}=context();expect(await requireMessAccess(req,res,site,['manager'])).toMatchObject({id:site});
});
it('listing without a location returns only assigned operating locations',async()=>{
    state.replies.push({data:{owner_id:'owner'}},{data:[grant()]},{data:[{id:site},{id:'other'}]});const {req,res}=context();expect(await getScopedMessIds(req,res)).toEqual([site]);
});
it('StayServe resolves an order location from the record and rejects a borrowed branch role',async()=>{
    state.replies.push({data:{mess_id:site}},{data:{id:site,org_id:org}},{data:{owner_id:'owner'}},{data:[grant('other')]});const {req,res}=context();req.path=`/orders/${invoice}/status`;req.method='POST';req.body.messId='other';const next=vi.fn();await requireServiceLocation(req,res,next);expect(res.statusCode).toBe(403);expect(next).not.toHaveBeenCalled();
});
it('StayServe fails closed on lookup failure',async()=>{
    state.replies.push({error:{message:'private'}});const {req,res}=context();req.path=`/orders/${invoice}/status`;req.method='POST';await requireServiceLocation(req,res,vi.fn());expect(res.statusCode).toBe(503);
});

async function markAttendance(patch={}, subscriber={status:'active',start_date:'2026-10-01',end_date:'2026-10-31',subscription_plans:{meals_included:['lunch']}}) {
    const {req,res}=context();
    req.body={messId:site,subscriberId:invoice,mealType:'lunch',date:'2026-10-03',status:'present',...patch};
    state.replies.push({data:{id:site,org_id:org}},{data:{owner_id:'actor'}},{data:subscriber});
    const route=attendanceRouter.stack.find(layer=>layer.route?.path==='/mark').route;
    for(const layer of route.stack) {
        let next=false;
        await layer.handle(req,res,()=>{next=true});
        if(!next)break;
    }
    return res;
}
it('attendance resolves the member within the selected location',async()=>{
    const res=await markAttendance({},null);
    expect(res.statusCode).toBe(404);
    expect(state.queries.find(query=>query.table==='subscribers').filters).toContainEqual(['eq','mess_id',site]);
    expect(state.queries.some(query=>query.table==='subscriber_attendance')).toBe(false);
});
it.each([{status:'inactive',start_date:'2026-10-01'},{status:'active',start_date:'2026-10-04'},{status:'active',start_date:'2026-09-01',end_date:'2026-10-02'},{status:'active',start_date:null}])('attendance rejects ineligible member %j',async member=>{
    const res=await markAttendance({}, {...member,subscription_plans:{meals_included:['lunch']}});
    expect(res.statusCode).toBe(409);
    expect(state.queries.some(query=>query.table==='subscriber_attendance')).toBe(false);
});
it.each([{date:'2026-02-30'},{mealType:'midnight'},{status:'unknown'},{subscriberId:'not-a-uuid'},{actor:'other'}])('attendance rejects invalid input %j before database access',async patch=>{
    const res=await markAttendance(patch);expect(res.statusCode).toBe(400);expect(state.db.from).not.toHaveBeenCalled();
});
it('attendance allows an active member on a subscription boundary date',async()=>{
    const {req,res}=context();req.body={messId:site,subscriberId:invoice,mealType:'lunch',date:'2026-10-03',status:'present'};
    state.replies.push({data:{id:site,org_id:org}},{data:{owner_id:'actor'}},{data:{status:'active',start_date:'2026-10-03',end_date:'2026-10-03',subscription_plans:{meals_included:['lunch']}}},{data:null},{data:null});
    const route=attendanceRouter.stack.find(layer=>layer.route?.path==='/mark').route;
    await route.stack.at(-1).handle(req,res);
    expect(res.statusCode).toBe(200);expect(state.queries.at(-1).filters[0][0]).toBe('insert');
});
const renewedMember={id:invoice,billing_mode:'fixed_period_v1',status:'paused',start_date:'2026-10-01',end_date:'2026-10-31',
    subscription_plans:{name:'Mutable plan',meals_included:['breakfast']},member_fixed_contracts:[
        {starts_on:'2026-10-01',ends_on:'2026-10-31',meals:['lunch'],plan_name:'Original',invoices:{status:'generated'}},
        {starts_on:'2026-11-01',ends_on:'2026-11-30',meals:['dinner'],plan_name:'Renewal',credit_approved_by:'actor',invoices:{status:'generated'}}]};
it('attendance grid uses the service-date renewal even when original subscriber dates/status are stale',async()=>{
    const {req,res}=context();req.query={messId:site,date:'2026-11-01'};
    state.replies.push({data:{id:site,org_id:org}},{data:{owner_id:'actor'}},{data:[renewedMember]},{data:[]});
    const route=attendanceRouter.stack.find(layer=>layer.route?.path==='/'&&layer.route.methods.get).route;
    await route.stack.at(-1).handle(req,res);expect(res.body.grid[0].plan_name).toBe('Renewal');expect(res.body.grid[0].meals.dinner.included).toBe(true);
    expect(state.queries.find(query=>query.table==='subscribers').filters).toContainEqual(['or','status.eq.active,billing_mode.eq.fixed_period_v1']);
});
it('single attendance marking does not borrow renewal credit for the original unpaid period',async()=>{
    const res=await markAttendance({},renewedMember);expect(res.statusCode).toBe(409);
    expect(state.queries.some(query=>query.table==='subscriber_attendance')).toBe(false);
});
it('fixed attendance toggle requires session redemption even for an approved renewal',async()=>{
    const {req,res}=context();req.body={messId:site,subscriberId:invoice,mealType:'dinner',date:'2026-11-01',status:'present'};
    state.replies.push({data:{id:site,org_id:org}},{data:{owner_id:'actor'}},{data:renewedMember},{data:null},{data:null});
    const route=attendanceRouter.stack.find(layer=>layer.route?.path==='/mark').route;
    await route.stack.at(-1).handle(req,res);expect(res.statusCode).toBe(409);expect(res.body.code).toBe('FIXED_REDEMPTION_REQUIRED');
});
