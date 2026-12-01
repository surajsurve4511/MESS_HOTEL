/** Exact adjustment math and safe API acknowledgements, no network. Codex, 2026-10-07. */
import {beforeEach,expect,it,vi} from 'vitest';
const db=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('../platform/data/supabase.js',()=>({default:db}));
vi.mock('../platform/observability/logger.js',()=>({logger:{warn:vi.fn()}}));
import {adjustedInvoiceBalance,creditNoteInputSchema,creditNoteReceiptSchema} from '@hospitalityos/contracts/credit-notes';
import {collectionReceiptSchema} from '@hospitalityos/contracts/collections';
import {issueCreditNote} from '../products/mess/creditNotes.js';
import {invoiceBalance} from '../products/mess/collections.js';
const id='10000000-0000-4000-8000-000000000001';
const input={key:id,invoiceId:id,amountPaise:100000,reason:'Agreed cancellation adjustment',expected:{billedPaise:300000,paidPaise:250000,creditPaise:0}};
const receipt={...adjustedInvoiceBalance(300000,250000,100000),key:id,invoiceId:id,creditNoteId:id,actorId:id,amountPaise:100000,reason:input.reason,moneyReturned:false,replayed:false};
const context=()=>({req:{body:input,user:{id,org_id:'verified-org'}},res:{statusCode:200,status(code){this.statusCode=code;return this},json(body){this.body=body;return this}}});
beforeEach(()=>{db.rpc.mockReset();});
it.each([[300000,100000,50000,150000,0],[300000,250000,100000,0,50000],[300000,0,300000,0,0],[300000,300000,300000,0,300000],[101,100,2,0,1]])('exact debt/liability for %s/%s/%s',(bill,paid,credit,due,owed)=>{
    expect(adjustedInvoiceBalance(bill,paid,credit)).toMatchObject({remainingPaise:due,memberCreditPaise:owed});
});
it.each([[100,101,0],[100,0,101],[1.1,0,0],[100,-1,0],[100,0,NaN],[Number.MAX_SAFE_INTEGER+1,0,0]])('corrupt ledger %j fails closed',(...args)=>{
    expect(()=>adjustedInvoiceBalance(...args)).toThrow();
});
it.each([{amountPaise:0},{amountPaise:1.5},{amountPaise:1000000001},{reason:' '},{reason:'a'.repeat(501)},{actorId:id},{refund:true},{expected:{billedPaise:1}}])('rejects unsafe credit input %j',patch=>{
    expect(creditNoteInputSchema.safeParse({...input,...patch}).success).toBe(false);
});
it('derives credits and member liabilities separately from collections',()=>{
    expect(invoiceBalance({amount_due:'3000',payments:[{amount:'2500'}],member_invoice_credit_notes:[{amount_paise:'100000'}]}))
        .toMatchObject({billedPaise:300000,paidPaise:250000,creditPaise:100000,netBilledPaise:200000,remainingPaise:0,memberCreditPaise:50000,balanceReviewRequired:false});
});
it.each([null,true,-1,0,1.5,'bad','9007199254740992',300001])('rejects corrupt or excessive stored credits %s',amount=>{
    expect(invoiceBalance({amount_due:3000,member_invoice_credit_notes:[{amount_paise:amount}]}).balanceReviewRequired).toBe(true);
});
it('posts only through the transaction with the authenticated owner identity',async()=>{
    const {req,res}=context();db.rpc.mockResolvedValue({data:receipt});await issueCreditNote(req,res);
    expect(db.rpc).toHaveBeenCalledWith('issue_member_credit_note',{p_org:'verified-org',p_actor:id,p_input:input});expect(res.body.data).toEqual(receipt);
});
it.each([{moneyReturned:true},{memberCreditPaise:0},{creditPaise:100001},{actorId:'20000000-0000-4000-8000-000000000001'},{reason:'Changed reason'}])('rejects mismatched credit receipt %j',async patch=>{
    const {req,res}=context();db.rpc.mockResolvedValue({data:{...receipt,...patch}});await issueCreditNote(req,res);
    expect(res.statusCode).toBe(503);expect(res.body.outcome).toBeUndefined();
});
it.each(['CREDIT_BALANCE_CHANGED','CREDIT_EXCEEDS_BILL','EFFECTIVE_CANCELLATION_REQUIRED','BALANCE_REVIEW_REQUIRED','CREDIT_INPUT_INVALID','CREDIT_LOCATION_UNAVAILABLE','CREDIT_BILL_UNAVAILABLE'])('explicit rollback %s permits editing',async message=>{
    const {req,res}=context();db.rpc.mockResolvedValue({error:{message}});await issueCreditNote(req,res);expect(res.statusCode).toBe(409);expect(res.body.outcome).toBe('not_issued');
});
it.each(['CREDIT_ACCESS_DENIED','PRODUCT_INACTIVE','IDEMPOTENCY_CONFLICT','private database error'])('retains unresolved keys for %s',async message=>{
    const {req,res}=context();db.rpc.mockResolvedValue({error:{message}});await issueCreditNote(req,res);expect(res.statusCode).toBeGreaterThanOrEqual(400);expect(res.body.outcome).toBeUndefined();expect(res.body.error).not.toContain('private');
});
it('network failures never claim an adjustment rolled back',async()=>{
    const {req,res}=context();db.rpc.mockRejectedValue(Error('private'));await issueCreditNote(req,res);expect(res.statusCode).toBe(503);expect(res.body.outcome).toBeUndefined();
});
it('accepts a historical collection receipt and a credit-adjusted new collection',()=>{
    const old={key:id,invoiceId:id,paymentId:id,amountPaise:100000,totalPaidPaise:100000,invoiceAmountPaise:300000,remainingPaise:200000,status:'partial',evidence:'staff_recorded',replayed:true};
    expect(collectionReceiptSchema.safeParse(old).success).toBe(true);
    const next={...old,amountPaise:150000,totalPaidPaise:250000,remainingPaise:0,creditPaise:50000,status:'paid'};
    expect(collectionReceiptSchema.safeParse(next).success).toBe(true);
    expect(collectionReceiptSchema.safeParse({...next,creditPaise:49999}).success).toBe(false);
    expect(creditNoteReceiptSchema.safeParse(receipt).success).toBe(true);
});
