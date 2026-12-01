/** Isolated pure product and payment contract tests; no credentials or network. Codex, 2026-10-01. */
import { createHmac } from 'node:crypto'
import { describe,it,expect,vi } from 'vitest'
vi.mock('../platform/data/supabase.js',()=>({ default:{} }))
import { hasProductAccess, getPlan, products as serverProducts } from '../platform/subscriptions/products.js'
import { validSignature,validProviderPlan,validCapturedPayment } from '../platform/subscriptions/paymentSecurity.js'
import { products,activeSubscription } from '../../../workspace/src/features/products/catalog'
import { priceToPaise } from '../../../workspace/src/features/products/roomService'

describe('subscription product business rules',()=>{
  it('shares exactly three product prices between UI and server',()=>{
    expect(products).toEqual(serverProducts)
    expect(products.map(product=>product.id)).toEqual(['mess','restaurant','room_service'])
    expect(getPlan('room_service','starter').monthlyPaise).toBe(199900)
  })
  it.each(['trial','active'])('allows only a future %s access period',status=>{
    const sub={ id:'test',product_id:'mess' as const,plan_id:'starter' as const,status,current_period_end:'2026-10-15T00:00:00Z',provider_subscription_id:null,cancel_at_period_end:false }
    expect(hasProductAccess(sub,Date.parse('2026-10-01T00:00:00Z'))).toBe(true)
    expect(activeSubscription(sub,Date.parse('2026-10-01T00:00:00Z'))).toBe(true)
    expect(hasProductAccess(sub,Date.parse(sub.current_period_end))).toBe(false)
  })
  it.each(['created','authenticated','pending','halted','cancelled','completed','paused'])('does not unlock %s subscriptions',status=>{
    expect(hasProductAccess({ status,current_period_end:'2099-01-01' })).toBe(false)
  })
  it.each([null,undefined,{}, { status:'active',current_period_end:'garbage' }])('fails closed for malformed access %j',value=>expect(hasProductAccess(value)).toBe(false))
})
describe('payment security',()=>{
  const secret='unit-test-secret-not-a-real-credential'
  const raw=Buffer.from('{ "event" : "subscription.charged" }')
  const sign=(value:string|Buffer)=>createHmac('sha256',secret).update(value).digest('hex')
  it('checks exact raw bytes, not parsed/reformatted JSON',()=>{
    expect(validSignature(raw,sign(raw),secret)).toBe(true)
    expect(validSignature(JSON.stringify(JSON.parse(raw.toString())),sign(raw),secret)).toBe(false)
  })
  it.each(['',null,'a'.repeat(63),'g'.repeat(64),'0'.repeat(64)])('rejects malformed or forged signature %j',signature=>expect(validSignature(raw,signature,secret)).toBe(false))
  it('does not verify without a configured secret',()=>expect(validSignature(raw,sign(raw),undefined)).toBe(false))
  it('uses payment|subscription order for recurring signatures',()=>{
    expect(validSignature('pay_test|sub_test',sign('pay_test|sub_test'),secret)).toBe(true)
    expect(validSignature('sub_test|pay_test',sign('pay_test|sub_test'),secret)).toBe(false)
  })
  it('requires exact monthly INR pricing',()=>{
    const plan={ period:'monthly',interval:1,item:{ currency:'INR',amount:199900 } }
    expect(validProviderPlan(plan,199900)).toBe(true)
    expect(validProviderPlan({...plan,interval:12},199900)).toBe(false)
    expect(validProviderPlan({...plan,item:{ currency:'USD',amount:199900 } },199900)).toBe(false)
    expect(validProviderPlan(plan,1)).toBe(false)
  })
  it('never activates an authorization payment, refund or wrong amount',()=>{
    const payment={ status:'captured',currency:'INR',amount:199900,amount_refunded:0 }
    expect(validCapturedPayment(payment,199900)).toBe(true)
    expect(validCapturedPayment({...payment,status:'authorized'},199900)).toBe(false)
    expect(validCapturedPayment({...payment,amount_refunded:1},199900)).toBe(false)
    expect(validCapturedPayment(payment,1)).toBe(false)
  })
})
describe('integer paise pricing',()=>{
  it.each([['1',100],['250.50',25050],['0.01',1],['100000',10000000]])('parses %s exactly', (value,expected)=>expect(priceToPaise(value as string)).toBe(expected))
  it.each(['-1','0','1.001','1e3','NaN','Infinity','1,000','100001'])('rejects %s',value=>expect(()=>priceToPaise(value)).toThrow())
})
