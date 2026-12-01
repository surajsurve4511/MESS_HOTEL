/** StayServe staff and token-authenticated guest API. Codex, 2026-10-01. */
import { Router } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import supabaseAdmin from '../../platform/data/supabase.js';
import { validate } from '../../platform/security/validate.js';
import { getPlan, requireProduct, verifyPublicProduct } from '../../platform/subscriptions/products.js';
import { requireRole } from '../../platform/security/security.js';
import { logger } from '../../platform/observability/logger.js';
import { rotateStayGuestLink } from './guestLinks.js';
import { requireServiceLocation } from './locationScope.js';

export const staffRouter = Router();
export const guestRouter = Router();
const uuid = z.string().uuid();
const roomInput = z.object({ messId: uuid, roomNumber: z.string().trim().min(1).max(20) }).strict();
const menuInput = z.object({ messId: uuid, name: z.string().trim().min(1).max(100),
    pricePaise: z.number().int().min(1).max(10000000), availableServings: z.number().int().min(0).max(100000) }).strict();
const itemsSchema = z.array(z.object({ id: uuid, quantity: z.number().int().min(1).max(20) }).strict()).min(1).max(20)
    .refine(items => new Set(items.map(item => item.id)).size === items.length, 'Duplicate menu items');
const safeError = error => {
    const messages = { ROOM_NOT_FOUND:'Room not found', STAY_INACTIVE:'This stay is no longer active',
        PRODUCT_INACTIVE:'The hotel room-service subscription is inactive', ITEM_UNAVAILABLE:'A dish is unavailable. Refresh the menu.',
        IDEMPOTENCY_CONFLICT:'This retry key belongs to a different request', INVALID_TRANSITION:'The order status changed. Refresh and retry.',
        ORDERS_PENDING:'Finish or cancel outstanding orders first', AMOUNT_MISMATCH:'The folio balance changed. Refresh before collecting.',
        FOLIO_UNSETTLED:'Settle the food-service folio before checkout', REFERENCE_REQUIRED:'A payment reference is required',
        ROOM_LIMIT:'Your plan room limit has been reached', LOCATION_CLOSING:'This location is closing. New stays, extensions and orders are blocked.',
        LOCATION_INACTIVE:'This location is inactive', RECORD_DELETION_DISABLED:'History deletion is disabled' };
    return Object.entries(messages).find(([code]) => error?.message?.includes(code))?.[1];
};
/** Convert operational conflicts to safe messages; never expose PostgreSQL details. */
const handle = action => async (req, res, next) => {
    try { await action(req, res, next); } catch (error) {
        const known = safeError(error);
        if (known || error?.code === '23505') return res.status(409).json({ error: known || 'This record already exists or the room is occupied' });
        logger.error({ category: 'STAYSERVE_UNAVAILABLE' }, 'Room-service operation failed');
        return res.status(503).json({ error: 'Room service is unavailable. Verify the platform migrations.' });
    }
};
async function result(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data;
}
/** Verify a location within the authenticated account before adding a room or menu item. */
async function ownLocation(req, res) {
    const location = await result(supabaseAdmin.from('messes').select('id').eq('id', req.body.messId).eq('org_id', req.user.org_id).maybeSingle());
    if (!location) { res.status(404).json({ error: 'Location not found' }); return false; }
    return true;
}

staffRouter.use(requireRole('admin','owner','manager'), requireProduct('room_service'), requireServiceLocation);
staffRouter.get('/', handle(async (req, res) => {
    const org = req.user.org_id;
    const [rooms, stays, menu, orders, payments, locations, balances] = await Promise.all([
        result(supabaseAdmin.from('hotel_rooms').select('id,mess_id,room_number').eq('org_id', org).eq('mess_id',req.serviceMessId).is('deleted_at', null).order('room_number').limit(500)),
        result(supabaseAdmin.from('hotel_stays').select('id,room_id,guest_name,status,expires_at,checked_in_at,hotel_rooms!inner(mess_id)').eq('org_id', org).eq('status','active').eq('hotel_rooms.mess_id',req.serviceMessId).limit(500)),
        result(supabaseAdmin.from('service_menu_items').select('id,mess_id,name,price_paise,available_servings,revision').eq('org_id', org).eq('mess_id',req.serviceMessId).is('deleted_at',null).order('name').limit(500)),
        result(supabaseAdmin.from('service_orders').select('id,stay_id,mess_id,total_paise,status,created_at,service_order_items(name,quantity,unit_price_paise)').eq('org_id', org).eq('mess_id',req.serviceMessId).order('created_at', { ascending:false }).limit(500)),
        result(supabaseAdmin.from('stay_folio_payments').select('id,stay_id,amount_paise,method,created_at,hotel_stays!inner(hotel_rooms!inner(mess_id))').eq('org_id', org).eq('hotel_stays.hotel_rooms.mess_id',req.serviceMessId).order('created_at', { ascending:false }).limit(500)),
        result(supabaseAdmin.from('messes').select('id,name').eq('org_id', org).eq('id',req.serviceMessId).order('name').limit(100)),
        result(supabaseAdmin.rpc('stayserve_balances',{ p_org:org })),
    ]);
    res.json({ rooms, stays, menu, orders, payments, locations, balances:balances.filter(balance=>stays.some(stay=>stay.id===balance.stay_id)), subscription:req.productSubscription, limit:500 });
}));
staffRouter.post('/rooms', validate({ body: roomInput }), handle(async (req,res) => {
    if (!await ownLocation(req,res)) return;
    res.status(201).json(await result(supabaseAdmin.rpc('stayserve_add_room', {
        p_org:req.user.org_id,p_mess:req.body.messId,p_number:req.body.roomNumber,
        p_limit:getPlan('room_service',req.productSubscription?.plan_id || 'starter').capacity,
    })));
}));
staffRouter.post('/menu', validate({ body: menuInput }), handle(async (req,res) => {
    if (!await ownLocation(req,res)) return;
    res.status(201).json(await result(supabaseAdmin.from('service_menu_items').insert({ org_id:req.user.org_id,
        mess_id:req.body.messId,name:req.body.name,price_paise:req.body.pricePaise,available_servings:req.body.availableServings }).select('id').single()));
}));
staffRouter.patch('/menu/:id', validate({ params:z.object({ id:uuid }),body:menuInput.omit({ messId:true }).extend({ expectedRevision:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) }) }), handle(async(req,res) => {
    const item = await result(supabaseAdmin.from('service_menu_items').update({ name:req.body.name,price_paise:req.body.pricePaise,
        available_servings:req.body.availableServings,updated_at:new Date().toISOString() }).eq('id',req.params.id).eq('org_id',req.user.org_id)
        .eq('revision',req.body.expectedRevision).select('id').maybeSingle());
    if (!item) return res.status(409).json({ error:'This menu item changed or is unavailable. Refresh and reopen the edit before restocking.' });
    res.json(item);
}));
staffRouter.post('/stays', validate({ body:z.object({ roomId:uuid,guestName:z.string().trim().min(1).max(100),
    expiresAt:z.string().datetime().refine(value => Date.parse(value)>Date.now() && Date.parse(value)<=Date.now()+30*86400000,'Stay expiry must be within 30 days') }).strict() }),handle(async(req,res) => {
    const token=randomBytes(32).toString('hex');
    const stay=await result(supabaseAdmin.rpc('stayserve_check_in',{ p_org:req.user.org_id,p_room:req.body.roomId,
        p_name:req.body.guestName,p_hash:createHash('sha256').update(token).digest('hex'),p_expiry:req.body.expiresAt }));
    res.set('Cache-Control','no-store').status(201).json({ id:stay.id,guestPath:`/stay#${token}` });
}));
staffRouter.post('/stays/:id/guest-link', validate({ params: z.object({ id: uuid }), body: z.object({}).strict() }), handle(rotateStayGuestLink));
staffRouter.post('/orders/:id/status',validate({ params:z.object({ id:uuid }),body:z.object({ status:z.enum(['accepted','preparing','out_for_delivery','delivered','cancelled']) }).strict() }),handle(async(req,res) => {
    res.json(await result(supabaseAdmin.rpc('stayserve_transition',{ p_org:req.user.org_id,p_actor:req.user.id,p_order:req.params.id,p_status:req.body.status })));
}));
staffRouter.post('/stays/:id/settle',validate({ params:z.object({ id:uuid }),body:z.object({ key:uuid,amountPaise:z.number().int().positive().max(1000000000),
    method:z.enum(['cash','upi','card']),reference:z.string().trim().max(100).nullable() }).strict().refine(value => value.method==='cash' || Boolean(value.reference),'Reference required for electronic payments') }),handle(async(req,res) => {
    res.status(201).json(await result(supabaseAdmin.rpc('stayserve_settle',{ p_org:req.user.org_id,p_actor:req.user.id,p_stay:req.params.id,
        p_key:req.body.key,p_amount:req.body.amountPaise,p_method:req.body.method,p_reference:req.body.reference })));
}));
staffRouter.post('/stays/:id/checkout',validate({ params:z.object({ id:uuid }),body:z.object({}).strict() }),handle(async(req,res) => {
    const stay=await result(supabaseAdmin.rpc('stayserve_check_out',{ p_org:req.user.org_id,p_stay:req.params.id }));
    res.json({ id:stay.id,status:stay.status });
}));

/** Tokens live in the browser URL fragment and a header, not server URLs or stored plaintext. */
guestRouter.use(handle(async(req,res,next) => {
    const token=req.get('x-stay-token');
    if (typeof token!=='string' || !/^[a-f0-9]{64}$/.test(token)) { res.status(401).json({ error:'Open the private link provided at check-in' }); return; }
    req.stayTokenHash=createHash('sha256').update(token).digest('hex');
    const stay=await result(supabaseAdmin.from('hotel_stays').select('id,org_id,room_id,status,expires_at').eq('guest_token_hash',req.stayTokenHash).maybeSingle());
    if (!stay || stay.status!=='active' || Date.parse(stay.expires_at)<=Date.now()) { res.status(401).json({ error:'This guest link has expired or the stay has ended' }); return; }
    req.stay=stay;
    next();
}));
guestRouter.get('/',handle(async(req,res) => {
    const room=await result(supabaseAdmin.from('hotel_rooms').select('room_number,mess_id').eq('id',req.stay.room_id).eq('org_id',req.stay.org_id).single());
    const [menu,orders,payments,active,balances]=await Promise.all([
        result(supabaseAdmin.from('service_menu_items').select('id,name,price_paise,available_servings').eq('org_id',req.stay.org_id).eq('mess_id',room.mess_id).is('deleted_at',null).order('name').limit(500)),
        result(supabaseAdmin.from('service_orders').select('id,status,total_paise,created_at,service_order_items(name,quantity,unit_price_paise)').eq('stay_id',req.stay.id).order('created_at',{ ascending:false }).limit(500)),
        result(supabaseAdmin.from('stay_folio_payments').select('amount_paise').eq('stay_id',req.stay.id).limit(500)),
        verifyPublicProduct(req.stay.org_id,'room_service'),
        result(supabaseAdmin.rpc('stayserve_balances',{ p_org:req.stay.org_id })),
    ]);
    res.set('Cache-Control','no-store').json({ roomNumber:room.room_number,menu,orders,payments,orderingAvailable:active,
        duePaise:balances.find(balance=>balance.stay_id===req.stay.id)?.due_paise || 0 });
}));
guestRouter.post('/orders',validate({ body:z.object({ key:uuid,items:itemsSchema }).strict() }),handle(async(req,res) => {
    const items=[...req.body.items].sort((a,b) => a.id.localeCompare(b.id));
    const order=await result(supabaseAdmin.rpc('stayserve_place_order',{ p_hash:req.stayTokenHash,p_key:req.body.key,p_items:items }));
    res.status(201).json({ id:order.id,status:order.status,total_paise:order.total_paise });
}));
