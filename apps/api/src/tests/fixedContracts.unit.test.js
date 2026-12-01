/** Fixed-contract validation and transaction boundary checks; no network. Codex, 2026-10-05. */
import {beforeEach,expect,it,vi} from 'vitest';
const db=vi.hoisted(()=>({rpc:vi.fn(),from:vi.fn()}));
vi.mock('../platform/data/supabase.js',()=>({default:db}));
import {fixedContractInputSchema,fixedRenewalInputSchema} from '@hospitalityos/contracts/fixed-contracts';
import {serviceEntitlement,fixedSummary} from '../products/mess/fixedEntitlement.js';
import {createFixedContract} from '../products/mess/fixedContracts.routes.js';
import {cancelFixedContract} from '../products/mess/cancellations.js';
import {cancellationInputSchema} from '@hospitalityos/contracts/cancellations';
import membersRouter from '../products/mess/members.routes.js';
const uuid='10000000-0000-4000-8000-000000000001';
const input={key:uuid,messId:uuid,planId:uuid,name:'Test member',phone:'',startsOn:'2026-10-01',endsOn:'2026-10-31',
    expectedTerms:{name:'Fixed fee',pricePaise:300000,meals:['lunch']},creditReason:null};
const receipt={key:uuid,subscriberId:uuid,invoiceId:uuid,contractId:uuid,pricePaise:300000,planName:'Fixed fee',meals:['lunch'],
    startsOn:'2026-10-01',endsOn:'2026-10-31',policyVersion:'fixed-period-v1',creditApproved:false,replayed:false};
const context=()=>({req:{body:input,user:{id:'verified-actor',org_id:'verified-org'}},res:{statusCode:200,status(code){this.statusCode=code;return this},json(body){this.body=body;return this}}});
beforeEach(()=>{db.rpc.mockReset();db.from.mockReset()});
it.each([{actor:'forged'},{startsOn:'2026-02-30'},{endsOn:'2026-09-30'},{name:''},{creditReason:''},{creditReason:'no'},{expectedTerms:{...input.expectedTerms,pricePaise:1.5}},{expectedTerms:{...input.expectedTerms,meals:['lunch','lunch']}}])('rejects malformed contract %j',patch=>{
    expect(fixedContractInputSchema.safeParse({...input,...patch}).success).toBe(false);
});
it('creates only through the transaction with authenticated identity',async()=>{
    db.rpc.mockResolvedValue({data:receipt});const {req,res}=context();await createFixedContract(req,res);
    expect(db.rpc).toHaveBeenCalledWith('create_fixed_member_contract',{p_org:'verified-org',p_actor:'verified-actor',p_input:input});
    expect(res.body.data).toEqual(receipt);expect(db.from).not.toHaveBeenCalled();
});
it.each([{pricePaise:1},{startsOn:'2026-10-02'},{creditApproved:true},{meals:['dinner']}])('rejects inconsistent receipt %j without claiming rollback',async patch=>{
    db.rpc.mockResolvedValue({data:{...receipt,...patch}});const {req,res}=context();await createFixedContract(req,res);
    expect(res.statusCode).toBe(503);expect(res.body.outcome).toBeUndefined();
});
it.each(['PLAN_CHANGED','FIXED_PLAN_REQUIRED','LOCATION_NOT_ACTIVE'])('known rollback %s permits correction',async message=>{
    db.rpc.mockResolvedValue({error:{message}});const {req,res}=context();await createFixedContract(req,res);expect(res.statusCode).toBe(409);expect(res.body.outcome).toBe('not_created');
});
it.each(['IDEMPOTENCY_CONFLICT','CONTRACT_ACCESS_DENIED','PRODUCT_INACTIVE','private failure'])('does not release retry keys for %s',async message=>{
    db.rpc.mockResolvedValue({error:{message}});const {req,res}=context();await createFixedContract(req,res);expect(res.statusCode).toBeGreaterThanOrEqual(400);expect(res.body.outcome).toBeUndefined();expect(res.body.error).not.toContain('private');
});
it('blocks the legacy enrollment path without creating an orphan profile',async()=>{
    const route=membersRouter.stack.find(layer=>layer.route?.path==='/'&&layer.route.methods.post).route;
    const {req,res}=context();await route.stack[0].handle(req,res);expect(res.statusCode).toBe(409);expect(db.from).not.toHaveBeenCalled();
});
it.each([{absence_credit:true},{price_per_meal:20},{price_monthly:0},{price_monthly:10.001},{meals_included:['lunch','lunch']}])('new templates reject incompatible rules %j',async patch=>{
    const route=membersRouter.stack.find(layer=>layer.route?.path==='/plans'&&layer.route.methods.post).route;
    const {req,res}=context();req.body={messId:uuid,name:'Fixed fee',price_monthly:3000,meals_included:['lunch'],...patch};
    const next=vi.fn();await route.stack[0].handle(req,res,next);expect(res.statusCode).toBe(400);expect(next).not.toHaveBeenCalled();
});
const renewal=(({name,phone,...terms})=>({...terms,subscriberId:uuid}))(input);
it('renewals identify an existing member without rewriting identity fields',()=>{
    expect(fixedRenewalInputSchema.safeParse(renewal).success).toBe(true);
    for(const patch of [{name:'replacement'},{phone:'replacement'},{subscriberId:null},{endsOn:'2026-09-30'}])
        expect(fixedRenewalInputSchema.safeParse({...renewal,...patch}).success).toBe(false);
    expect(fixedContractInputSchema.safeParse(renewal).success).toBe(false);
});
it('checks the member identity in a renewal receipt',async()=>{
    const {req,res}=context();req.body={...renewal,subscriberId:'20000000-0000-4000-8000-000000000001'};
    db.rpc.mockResolvedValue({data:receipt});await createFixedContract(req,res);expect(res.statusCode).toBe(503);expect(res.body.outcome).toBeUndefined();
});
it.each(['CONTRACT_PERIOD_OVERLAP','RENEWAL_MEMBER_REQUIRED'])('renewal rejection %s permits correction, without a direct-write fallback',async message=>{
    const {req,res}=context();req.body=renewal;db.rpc.mockResolvedValue({error:{message}});await createFixedContract(req,res);
    expect(res.body.outcome).toBe('not_created');expect(db.from).not.toHaveBeenCalled();
});
const period=(starts_on,ends_on,funded=false,meals=['lunch'])=>({starts_on,ends_on,meals,plan_name:'Frozen',invoices:{status:funded?'paid':'generated'},credit_approved_by:null});
const member=contracts=>({billing_mode:'fixed_period_v1',status:'active',start_date:'2026-10-01',end_date:'2026-10-31',member_fixed_contracts:contracts});
it('future funding never unlocks the current unpaid period even when member status says active',()=>{
    const sub=member([period('2026-10-01','2026-10-31'),period('2026-11-01','2026-11-30',true,['dinner'])]);
    expect(serviceEntitlement(sub,'2026-10-10')).toBeNull();expect(fixedSummary(sub,'2026-10-10').status).toBe('awaiting_payment');
    expect(serviceEntitlement(sub,'2026-11-01')).toEqual({name:'Frozen',meals:['dinner']});
    expect(serviceEntitlement(sub,'2026-12-01')).toBeNull();
});
it('approved renewal credit works even while the old aggregate status is paused',()=>{
    const sub={...member([{...period('2026-11-01','2026-11-30'),credit_approved_by:uuid}]),status:'paused'};
    expect(serviceEntitlement(sub,'2026-11-30')?.meals).toEqual(['lunch']);
});
it('gaps and overlapping corrupt history fail closed',()=>{
    const sub=member([period('2026-10-01','2026-10-10',true),period('2026-10-12','2026-10-31',true)]);
    expect(serviceEntitlement(sub,'2026-10-11')).toBeNull();
    expect(serviceEntitlement(member([period('2026-10-01','2026-10-31',true),period('2026-10-01','2026-10-31',true)]),'2026-10-02')).toBeNull();
});
it('history remains sorted and upcoming access is not advertised as active',()=>{
    const sub=member([period('2026-12-01','2026-12-31',true),period('2026-11-01','2026-11-30',true)]);
    const summary=fixedSummary(sub,'2026-10-05');expect(summary.status).toBe('scheduled');expect(summary.selected.starts_on).toBe('2026-11-01');expect(summary.last_contract_end).toBe('2026-12-31');
});
it('supports the pre-renewal object relation while preserving legacy eligibility',()=>{
    expect(serviceEntitlement(member(period('2026-10-01','2026-10-31',true)),'2026-10-02')?.meals).toEqual(['lunch']);
    const legacy={status:'active',start_date:'2026-10-01',end_date:'2026-10-31',subscription_plans:{name:'Legacy',meals_included:['breakfast']}};
    expect(serviceEntitlement(legacy,'2026-10-02')?.meals).toEqual(['breakfast']);expect(serviceEntitlement({...legacy,status:'paused'},'2026-10-02')).toBeNull();
});
const cancelInput={key:uuid,contractId:uuid,effectiveOn:'2026-10-12',reason:'Member requested service stop'};
const cancelReceipt={...cancelInput,cancellationId:uuid,subscriberId:uuid,invoiceId:uuid,actorId:uuid,financialsUnchanged:true,replayed:false};
const cancelContext=()=>{const ctx=context();ctx.req.body=cancelInput;ctx.req.user.id=uuid;return ctx};
it.each([{actorId:uuid},{refundPaise:1},{effectiveOn:'2026-02-30'},{reason:' '},{reason:'a'.repeat(501)},{contractId:null}])('rejects malformed cancellation %j',patch=>{
    expect(cancellationInputSchema.safeParse({...cancelInput,...patch}).success).toBe(false);
});
it('cancels only through the transaction with verified identity',async()=>{
    db.rpc.mockResolvedValue({data:cancelReceipt});const {req,res}=cancelContext();await cancelFixedContract(req,res);
    expect(db.rpc).toHaveBeenCalledWith('cancel_fixed_member_contract',{p_org:'verified-org',p_actor:uuid,p_input:cancelInput});
    expect(res.body.data).toEqual(cancelReceipt);expect(db.from).not.toHaveBeenCalled();
});
it.each([{key:'20000000-0000-4000-8000-000000000001'},{contractId:'20000000-0000-4000-8000-000000000001'},
    {actorId:'20000000-0000-4000-8000-000000000001'},{effectiveOn:'2026-10-13'},{reason:'Another decision'},{financialsUnchanged:false}])('does not acknowledge mismatched cancellation %j',async patch=>{
    db.rpc.mockResolvedValue({data:{...cancelReceipt,...patch}});const {req,res}=cancelContext();await cancelFixedContract(req,res);
    expect(res.statusCode).toBe(503);expect(res.body.outcome).toBeUndefined();
});
it.each(['CANCELLATION_INPUT_INVALID','CANCELLATION_DATE_INVALID','CANCELLATION_ATTENDANCE_CONFLICT','CONTRACT_ALREADY_CANCELLED','CANCELLATION_LOCATION_UNAVAILABLE'])('known cancellation rollback %s allows correction',async message=>{
    db.rpc.mockResolvedValue({error:{message}});const {req,res}=cancelContext();await cancelFixedContract(req,res);
    expect(res.statusCode).toBe(409);expect(res.body.outcome).toBe('not_cancelled');
});
it.each(['CANCELLATION_ACCESS_DENIED','PRODUCT_INACTIVE','IDEMPOTENCY_CONFLICT','private database failure'])('retains cancellation key for %s',async message=>{
    db.rpc.mockResolvedValue({error:{message}});const {req,res}=cancelContext();await cancelFixedContract(req,res);
    expect(res.statusCode).toBeGreaterThanOrEqual(400);expect(res.body.outcome).toBeUndefined();expect(res.body.error).not.toContain('private');
});
it('network exceptions preserve the unknown cancellation outcome',async()=>{
    db.rpc.mockRejectedValue(Error('private'));const {req,res}=cancelContext();await cancelFixedContract(req,res);
    expect(res.statusCode).toBe(503);expect(res.body.outcome).toBeUndefined();
});
it.each([true,false])('cancellation overrides paid or approved-credit access (paid=%s)',paid=>{
    const cancelled={...period('2026-10-01','2026-10-31',paid),credit_approved_by:paid?null:uuid,member_contract_cancellations:{effective_on:'2026-10-12'}};
    const sub=member([cancelled,period('2026-11-01','2026-11-30',true)]);
    expect(serviceEntitlement(sub,'2026-10-11')?.meals).toEqual(['lunch']);expect(serviceEntitlement(sub,'2026-10-12')).toBeNull();
    expect(serviceEntitlement(sub,'2026-10-31')).toBeNull();expect(serviceEntitlement(sub,'2026-11-01')?.meals).toEqual(['lunch']);
    expect(fixedSummary(sub,'2026-10-12').status).toBe('cancelled');expect(fixedSummary(sub,'2026-10-11').status).toBe('active');
    expect(serviceEntitlement(member([{...cancelled,member_contract_cancellations:[{effective_on:'2026-10-12'}]}]),'2026-10-12')).toBeNull();
});

it('returns committed contract with warning when receipt schema drifts',async()=>{
 db.rpc.mockResolvedValue({data:{...receipt,policyVersion:'future'}});const {req,res}=context();await createFixedContract(req,res);
 expect(res.statusCode).toBe(200);expect(res.body.warning).toBe('COMMITTED_RECEIPT_SCHEMA_MISMATCH');expect(res.body.data.policyVersion).toBe('future');
});
