/** Mess reporting never guesses product identity or combines sales engines. Codex, 2026-10-03. */
import {beforeEach,expect,it,vi} from 'vitest';
const fixtures=vi.hoisted(()=>({from:vi.fn(),failure:null,invoices:null,records:null}));
vi.mock('../platform/data/supabase.js',()=>({default:{from:fixtures.from}}));
vi.mock('../platform/observability/logger.js',()=>({logger:{error:vi.fn()}}));
import router from '../operations/reporting/analytics.routes.js';
import dashboard from '../operations/reporting/dashboard.routes.js';

beforeEach(()=>{
    fixtures.failure=null;
    fixtures.invoices=null;
    fixtures.records=null;
    fixtures.from.mockReset().mockImplementation(table=>{
        const records={organizations:{owner_id:'owner'},messes:{id:'location'},subscribers:[{status:'active'}],subscriber_attendance:[],tasks:[],ingredients:[],
            invoices:fixtures.invoices??[{id:'bill',status:'paid',amount_due:100,payments:[{amount:100}]}],payments:[{amount:100}],workers:[],dishes:[],inventory_txns:[],...fixtures.records};
        if(!(table in records)) throw new Error('Unexpected product table: '+table);
        const builder={};
        for(const method of ['select','eq','gte','lt','in','order','limit','single','maybeSingle']) builder[method]=()=>builder;
        builder.then=(resolve,reject)=>Promise.resolve(fixtures.failure===table?{error:{message:'private database failure'}}:{data:records[table],count:0}).then(resolve,reject);
        return builder;
    });
});
async function report() {
    const req={query:{messId:'location',timeline:'7d'},user:{id:'owner',org_id:'business'}};
    const res={statusCode:200,status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}};
    await router.stack.find(layer=>layer.route?.path==='/dashboard').route.stack[0].handle(req,res);
    return res;
}
it('does not query restaurant/POS sales, return their metrics or substitute orders for attendance',async()=>{
    const res=await report();expect(res.statusCode).toBe(200);expect(res.body.revenue.thisMonth).toBe(100);
    expect(res.body.timelineTrend).toEqual([]);expect(res.body).not.toHaveProperty('restaurant');
    expect(res.body.revenue).not.toHaveProperty('posRevenue');expect(res.body.revenue).not.toHaveProperty('restaurantRevenue');
    expect(fixtures.from.mock.calls.flat()).not.toContain('restaurant_orders');expect(fixtures.from.mock.calls.flat()).not.toContain('pos_orders');
});
it.each(['subscribers','subscriber_attendance','invoices','payments'])('failed %s reads cannot become zero-value reports',async table=>{
    fixtures.failure=table;const res=await report();expect(res.statusCode).toBe(503);expect(res.body.error).not.toContain('private');expect(res.body).not.toHaveProperty('revenue');
});
it('reports net debt and unreturned member liability separately',async()=>{
    fixtures.invoices=[{id:'partial',status:'generated',amount_due:3000,payments:[{amount:1000}],member_invoice_credit_notes:[{amount_paise:50000}]},
        {id:'owed',status:'paid',amount_due:3000,payments:[{amount:3000}],member_invoice_credit_notes:[{amount_paise:100000}]},
        {id:'waived',status:'generated',amount_due:3000,payments:[],member_invoice_credit_notes:[{amount_paise:300000}]}];
    const res=await report();expect(res.body.revenue).toMatchObject({outstandingDues:1500,memberCreditLiability:1000,unpaidInvoices:1});
});
it('corrupt credit sums make reports unavailable, never smaller debts',async()=>{
    fixtures.invoices=[{id:'bad',amount_due:1,member_invoice_credit_notes:[{amount_paise:101}]}];
    expect((await report()).statusCode).toBe(503);
});
async function alerts() {
    const res={statusCode:200,status(code){this.statusCode=code;return this},json(body){this.body=body;return this}};
    await dashboard.stack.find(layer=>layer.route?.path==='/alerts').route.stack[0].handle({user:{org_id:'business'}},res);return res;
}
it('overdue alerts exclude waived debt and member credit liabilities',async()=>{
    fixtures.records={messes:[{id:'location'}],mess_inventory:[]};
    fixtures.invoices=[{amount_due:3000,payments:[],member_invoice_credit_notes:[{amount_paise:300000}]},
        {amount_due:3000,payments:[{amount:2500}],member_invoice_credit_notes:[{amount_paise:100000}]},
        {amount_due:3000,payments:[{amount:1000}],member_invoice_credit_notes:[{amount_paise:50000}]}];
    const res=await alerts();expect(res.statusCode).toBe(200);expect(res.body).toEqual([{type:'danger',message:'1 subscribers have unpaid invoices'}]);
});
it('unavailable invoice data cannot masquerade as no overdue alerts',async()=>{
    fixtures.records={messes:[{id:'location'}],mess_inventory:[]};fixtures.failure='invoices';expect((await alerts()).statusCode).toBe(503);
});
