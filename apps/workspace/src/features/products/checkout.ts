/** Load provider checkout on demand, never grant access from a browser callback. Codex, 2026-10-01. */
import { z } from 'zod'
import { platformRequest } from './api'

interface CheckoutResult { razorpay_payment_id:string;razorpay_subscription_id:string;razorpay_signature:string }
interface CheckoutOptions { key:string;subscription_id:string;name:string;handler:(value:CheckoutResult)=>void;modal:{ ondismiss:()=>void } }
interface Checkout { open:()=>void;on:(name:string,callback:()=>void)=>void }
declare global { interface Window { Razorpay?:new(options:CheckoutOptions)=>Checkout } }
let scriptPromise:Promise<void>|undefined
function loadCheckout():Promise<void> {
  if (window.Razorpay) return Promise.resolve()
  if (scriptPromise) return scriptPromise
  scriptPromise=new Promise((resolve,reject) => {
    const script=document.createElement('script')
    script.src='https://checkout.razorpay.com/v1/checkout.js';script.async=true
    script.onload=()=>{ if (window.Razorpay) resolve();else { scriptPromise=undefined;reject(new Error('Checkout did not initialize')) } }
    script.onerror=()=>{ script.remove();scriptPromise=undefined;reject(new Error('Payment checkout could not load. Please retry.')) }
    document.head.appendChild(script)
  })
  return scriptPromise
}
/** Returns after signed authorization verification; subscription activation awaits the server webhook. */
export async function startCheckout(product:string,plan:string):Promise<boolean> {
  await loadCheckout()
  const checkout=await platformRequest('/saas-billing/subscriptions',z.object({ subscriptionId:z.string(),keyId:z.string() }),{ product,plan })
  return new Promise((resolve,reject) => {
    if (!window.Razorpay) { reject(new Error('Checkout unavailable'));return }
    const widget=new window.Razorpay({ key:checkout.keyId,subscription_id:checkout.subscriptionId,name:'HospitalityOS',
      modal:{ ondismiss:()=>resolve(false) },handler:value=>{
        void platformRequest('/saas-billing/verify',z.object({ verified:z.boolean(),activation:z.string() }),{
          subscriptionId:checkout.subscriptionId,paymentId:value.razorpay_payment_id,signature:value.razorpay_signature,
        }).then(()=>resolve(true)).catch(reject)
      } })
    widget.on('payment.failed',()=>reject(new Error('Payment failed. Your subscription has not been activated.')))
    widget.open()
  })
}
