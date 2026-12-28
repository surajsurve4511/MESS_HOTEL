import {freezeDueMealSessions} from '../../products/mess/sessionWorker.js';
/** Owner-scoped recurring Razorpay subscriptions, mode isolation, reconciliation, and raw signed webhooks. Codex, 2026-11-24. */
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { rateLimitIdentity } from '../security/rateLimitIdentity.js';
import Razorpay from 'razorpay';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import supabaseAdmin from '../data/supabase.js';
import { authenticateToken } from '../identity/auth.routes.js';
import { requireActiveOrg } from '../security/security.js';
import { validate } from '../security/validate.js';
import { getPlan, productIds, requireProductOwner } from './products.js';
import { validSignature, validProviderPlan, validCapturedPayment, detectProviderMode } from './paymentSecurity.js';
import { logger } from '../observability/logger.js';
import { checkoutAvailability, requireCheckoutRelease } from './releasePolicy.js';

import {drainPaymentInbox,startPaymentInboxWorker} from './webhookWorker.js';
const router = express.Router();
router.use(rateLimit({ keyGenerator: req => rateLimitIdentity(req), windowMs: 60000, limit: 60, standardHeaders: true, legacyHeaders: false }));
const subscriptionIdSchema = z.string().regex(/^sub_[A-Za-z0-9]+$/).max(100);
const paymentIdSchema = z.string().regex(/^pay_[A-Za-z0-9]+$/).max(100);
const choice = z.object({ product: z.enum(productIds), plan: z.enum(['starter','pro']) }).strict();

/** No placeholder keys or gateway construction during import. */
function gateway() {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) throw new Error('BILLING_NOT_CONFIGURED');
    return new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
}
function configuredPlan(product, plan) {
    const id = process.env[`RAZORPAY_PLAN_${product.toUpperCase()}_${plan.toUpperCase()}`];
    if (!id) throw new Error('PLAN_NOT_CONFIGURED');
    return id;
}
function unavailable(res) {
    // Provider exceptions may contain customer details. Do not log their raw contents.
    logger.error({ category: 'BILLING_UNAVAILABLE' }, 'Subscription operation failed');
    return res.status(503).json({ error: 'Billing is unavailable. Contact the account administrator.' });
}
/** Provider notes never authorize an account; only our stored mapping does. */
async function linkedSubscription(id, orgId) {
    let query = supabaseAdmin.from('product_subscriptions').select('*').eq('provider_subscription_id', id);
    if (orgId) query = query.eq('org_id', orgId);
    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    return data;
}
/** Verify the charge against provider invoice, subscription, amount and currency. */
async function verifiedCharge(client, subscription, paymentId, amount) {
    const payment = await client.payments.fetch(paymentId);
    if (!validCapturedPayment(payment, amount) || !payment.invoice_id) throw new Error('INVALID_CHARGE');
    const invoice = await client.invoices.fetch(payment.invoice_id);
    if (invoice.subscription_id !== subscription.id || invoice.payment_id !== payment.id) throw new Error('CHARGE_NOT_LINKED');
    if (!Number.isInteger(subscription.current_end) || subscription.current_end <= 0) throw new Error('INVALID_PERIOD');
}
const eventStates = { 'subscription.charged':'active', 'subscription.authenticated':'authenticated',
    'subscription.pending':'pending', 'subscription.halted':'halted', 'subscription.cancelled':'cancelled',
    'subscription.completed':'completed', 'subscription.paused':'paused' };

router.post('/webhook', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
    if (!process.env.RAZORPAY_WEBHOOK_SECRET) return res.status(503).json({ error: 'Webhook is not configured' });
    if (!Buffer.isBuffer(req.body) || !validSignature(req.body, req.get('x-razorpay-signature'), process.env.RAZORPAY_WEBHOOK_SECRET))
        return res.status(400).json({ error: 'Invalid webhook signature' });
    let event;
    try { event = JSON.parse(req.body.toString('utf8')); } catch { return res.status(400).json({ error: 'Invalid webhook body' }); }
    if(!event||typeof event!=='object'||Array.isArray(event)||typeof event.event!=='string')return res.status(400).json({error:'Invalid webhook body'});
    try {
        const eventId=req.get('x-razorpay-event-id') || createHash('sha256').update(req.body).digest('hex');
        const {error}=await supabaseAdmin.rpc('receive_payment_webhook',{
            p_event:eventId,p_raw:req.body.toString('utf8'),p_hash:createHash('sha256').update(req.body).digest('hex'),
        });
        if(error)throw error;
        await drainPaymentInbox(verifyInboxEvent);
        return res.json({received:true});
    } catch (error) {
        if(error?.message==='WEBHOOK_ID_CONFLICT')return res.status(409).json({error:'Webhook event identity conflicts with its saved payload.',code:'WEBHOOK_ID_CONFLICT'});
        if(error?.message==='WEBHOOK_INPUT_INVALID')return res.status(400).json({error:'Invalid webhook input.',code:'WEBHOOK_INPUT_INVALID'});
        return unavailable(res);
    }
});

/** Signed payloads are persisted before provider calls; unknown event types are retained as ignored. */
export async function verifyInboxEvent(event) {
    if(!eventStates[event.event])return null;
    const incoming=event.payload?.subscription?.entity;
    if(!incoming?.id || !Number.isInteger(event.created_at))throw Error('INVALID_EVENT');
    const local=await linkedSubscription(incoming.id);
    if(!local)throw Error('MAPPING_NOT_READY');

    const serverMode = detectProviderMode(process.env.RAZORPAY_KEY_ID) || 'test';
    // Mode Isolation Invariant (SUB-10 / ACC-09): server mode must strictly match stored subscription mode
    if (local.mode !== serverMode) {
        throw Error(`MODE_MISMATCH: server mode ${serverMode} does not match subscription mode ${local.mode}`);
    }

    const client=gateway();
    const subscription=await client.subscriptions.fetch(incoming.id);
    if(subscription.plan_id!==configuredPlan(local.product_id,local.plan_id))throw Error('PLAN_MISMATCH');
    const charged=event.event==='subscription.charged';
    const paymentId=charged?event.payload?.payment?.entity?.id:null;
    const amount=getPlan(local.product_id,local.plan_id).monthlyPaise;
    let invoiceId=null;
    if(charged) {
        await verifiedCharge(client,incoming,paymentId,amount);
        invoiceId=event.payload?.payment?.entity?.invoice_id || event.payload?.invoice?.entity?.id || null;
    }
    const periodStart = incoming.current_start ? new Date(incoming.current_start * 1000).toISOString() : null;
    const periodEnd = charged ? new Date(incoming.current_end * 1000).toISOString() : null;

    return {
        paymentId,
        status: eventStates[event.event],
        periodEnd,
        amount: charged ? amount : null,
        mode: serverMode,
        invoiceId,
        periodStart
    };
}
/** Explicit startup keeps imports/test discovery free of timers. */
export function startBillingWorker(){return startPaymentInboxWorker(verifyInboxEvent);}

// An external scheduler calls this on serverless hosting; a missing secret fails closed.
router.post('/webhook-replay',async(req,res)=>{
    const secret=process.env.PAYMENT_INBOX_REPLAY_SECRET;
    const supplied=req.get('authorization')??'';
    if(!secret || !timingSafeEqual(createHash('sha256').update(supplied).digest(),createHash('sha256').update(`Bearer ${secret}`).digest()))
        return res.status(401).json({error:'Replay authorization required.'});
    const [payments,cutoffs]=await Promise.all([drainPaymentInbox(verifyInboxEvent),freezeDueMealSessions()]);
    if(!payments||!cutoffs)return res.status(503).json({error:'Replay incomplete; inspect worker alerts.'});
    return res.json({replayed:true});
});

router.use(express.json({ limit: '16kb' }), authenticateToken);
router.get('/checkout-status', (_req, res) => res.json({
    checkout: Object.fromEntries(productIds.map(product => [product, checkoutAvailability(product)])),
}));
router.post('/checkout', (_req, res) => res.status(410).json({ error: 'One-time SaaS checkout retired. Choose a subscription in /platform.' }));

router.get('/history', async (req, res) => {
    const { data, error } = await supabaseAdmin.from('product_payment_events').select('*')
        .eq('org_id', req.user.org_id).order('occurred_at', { ascending: false }).limit(100);
    if (error) return unavailable(res);
    return res.json({ data });
});

router.get('/invoices', async (req, res) => {
    const { data, error } = await supabaseAdmin.from('saas_invoices').select('*')
        .eq('org_id', req.user.org_id).order('issued_at', { ascending: false }).limit(50);
    if (error) return unavailable(res);
    return res.json({ data });
});

router.get('/invoices/:id', async (req, res) => {
    const { data, error } = await supabaseAdmin.from('saas_invoices').select('*')
        .eq('org_id', req.user.org_id)
        .or(`id.eq.${req.params.id},provider_invoice_id.eq.${req.params.id}`)
        .maybeSingle();
    if (error) return unavailable(res);
    if (!data) return res.status(404).json({ error: 'Invoice not found' });
    return res.json({ invoice: data });
});

router.get('/reconciliation', requireProductOwner, async (req, res) => {
    try {
        const [subsRes, ordersRes, eventsRes] = await Promise.all([
            supabaseAdmin.from('product_subscriptions').select('product_id, plan_id, status, mode, current_period_end, cancel_at_period_end, cancellation_requested_at, cancellation_confirmed_at, cancellation_effective_at, restart_count, last_event_at, provider_subscription_id').eq('org_id', req.user.org_id),
            supabaseAdmin.from('saas_subscription_orders').select('product_id, plan_id, status, mode, created_at, updated_at, error_message').eq('org_id', req.user.org_id).order('created_at', { ascending: false }).limit(10),
            supabaseAdmin.from('product_payment_events').select('event_type, amount_paise, currency, mode, occurred_at').eq('org_id', req.user.org_id).order('occurred_at', { ascending: false }).limit(10)
        ]);
        if (subsRes.error) throw subsRes.error;
        const serverMode = detectProviderMode(process.env.RAZORPAY_KEY_ID) || 'disabled';
        return res.json({
            serverMode,
            subscriptions: subsRes.data || [],
            recentOrders: ordersRes.data || [],
            recentEvents: eventsRes.data || []
        });
    } catch { return unavailable(res); }
});

router.post('/plan-change-preview', requireProductOwner, validate({ body: choice }), async (req, res) => {
    const { product, plan } = req.body;
    try {
        const { data, error } = await supabaseAdmin.rpc('preview_plan_change', {
            p_org: req.user.org_id,
            p_product: product,
            p_target_plan: plan
        });
        if (error) throw error;
        return res.json({ preview: data });
    } catch { return unavailable(res); }
});

router.post('/subscriptions', requireActiveOrg, requireProductOwner, validate({ body: choice }), requireCheckoutRelease, async (req, res) => {
    const { product, plan } = req.body;
    try {
        const availability = checkoutAvailability(product);
        const serverMode = availability.mode;
        const client = gateway();
        const planId = configuredPlan(product, plan);
        if (!validProviderPlan(await client.plans.fetch(planId), getPlan(product, plan).monthlyPaise)) throw new Error('PLAN_PRICE_MISMATCH');

        const claim = randomUUID();

        // 1. Record pending checkout order for outbound idempotency and reconcile (SUB-04 / INT-04)
        await supabaseAdmin.from('saas_subscription_orders').insert({
            org_id: req.user.org_id,
            product_id: product,
            plan_id: plan,
            claim_id: claim,
            mode: serverMode,
            status: 'pending'
        });

        // 2. Claim checkout in DB with mode and restart support (SUB-06 / SUB-10)
        const { data: local, error } = await supabaseAdmin.rpc('claim_product_checkout', {
            p_org_id: req.user.org_id,
            p_product_id: product,
            p_plan_id: plan,
            p_claim: claim,
            p_mode: serverMode
        });
        if (error) {
            if (error.message?.includes('CHECKOUT_RECONCILIATION_REQUIRED')) return res.status(409).json({ error: 'A checkout is being reconciled. Contact support before retrying.' });
            if (error.message?.includes('MODE_SWITCH_FORBIDDEN')) return res.status(409).json({ error: 'Active subscription cannot switch payment modes.' });
            throw error;
        }
        if (local.provider_subscription_id && local.plan_id !== plan) return res.status(409).json({ error: 'Contact support to migrate an existing subscription plan.' });

        const subscription = local.provider_subscription_id
            ? await client.subscriptions.fetch(local.provider_subscription_id)
            : await client.subscriptions.create({ plan_id: planId, total_count: 120, quantity: 1, customer_notify: true,
                notes: { account_id: req.user.org_id, product_id: product, checkout_claim: claim, mode: serverMode } });
        if (!['created','authenticated'].includes(subscription.status)) return res.status(409).json({ error: 'This subscription already exists. Manage it from billing.' });

        // Update order status to created
        await supabaseAdmin.from('saas_subscription_orders').update({
            status: 'created',
            provider_subscription_id: subscription.id,
            updated_at: new Date().toISOString()
        }).eq('claim_id', claim);

        if (!local.provider_subscription_id) {
            const { data, error: saveError } = await supabaseAdmin.from('product_subscriptions')
                .update({ provider_subscription_id: subscription.id, mode: serverMode, updated_at: new Date().toISOString() })
                .eq('id', local.id).eq('org_id', req.user.org_id).eq('checkout_claim', claim).select('id').single();
            if (saveError || !data) throw new Error('CHECKOUT_SAVE_FAILED');
        }
        return res.json({ subscriptionId: subscription.id, keyId: process.env.RAZORPAY_KEY_ID, mode: serverMode });
    } catch { return unavailable(res); }
});

router.post('/verify', requireProductOwner, validate({ body: z.object({ subscriptionId: subscriptionIdSchema,
    paymentId: paymentIdSchema, signature: z.string().regex(/^[a-f0-9]{64}$/i) }).strict() }), async (req, res) => {
    const { subscriptionId, paymentId, signature } = req.body;
    if (!validSignature(`${paymentId}|${subscriptionId}`, signature, process.env.RAZORPAY_KEY_SECRET))
        return res.status(400).json({ error: 'Invalid payment signature' });
    try {
        const local = await linkedSubscription(subscriptionId, req.user.org_id);
        if (!local) return res.status(404).json({ error: 'Subscription not found' });
        const serverMode = detectProviderMode(process.env.RAZORPAY_KEY_ID);
        if (serverMode && local.mode !== serverMode)
            return res.status(400).json({ error: 'Payment mode mismatch: subscription mode does not match configured provider' });
        // A signed authorization is not a paid period; only a verified charge activates access.
        return res.json({ verified: true, activation: 'awaiting_charge_webhook', mode: local.mode });
    } catch { return unavailable(res); }
});

router.post('/cancel', requireProductOwner, validate({ body: z.object({ subscriptionId: subscriptionIdSchema }).strict() }), async (req, res) => {
    try {
        const local = await linkedSubscription(req.body.subscriptionId, req.user.org_id);
        if (!local) return res.status(404).json({ error: 'Subscription not found' });
        if (local.cancel_at_period_end) {
            return res.json({
                cancelledAtPeriodEnd: true,
                alreadyCancelled: true,
                cancellationRequestedAt: local.cancellation_requested_at,
                cancellationConfirmedAt: local.cancellation_confirmed_at,
                cancellationEffectiveAt: local.cancellation_effective_at || local.current_period_end
            });
        }
        // 1. Record requested state in DB
        await supabaseAdmin.rpc('request_subscription_cancellation', {
            p_org_id: req.user.org_id,
            p_provider_subscription_id: local.provider_subscription_id
        });
        // 2. Provider cycle-end cancellation call
        await gateway().subscriptions.cancel(local.provider_subscription_id, true);
        // 3. Record confirmed state in DB
        const { data: updated, error } = await supabaseAdmin.rpc('confirm_subscription_cancellation', {
            p_org_id: req.user.org_id,
            p_provider_subscription_id: local.provider_subscription_id,
            p_effective_at: local.current_period_end
        });
        if (error) throw error;
        return res.json({
            cancelledAtPeriodEnd: true,
            cancellationRequestedAt: updated?.cancellation_requested_at,
            cancellationConfirmedAt: updated?.cancellation_confirmed_at,
            cancellationEffectiveAt: updated?.cancellation_effective_at || updated?.current_period_end || local.current_period_end
        });
    } catch { return unavailable(res); }
});

export default router;
