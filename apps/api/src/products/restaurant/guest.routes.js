/** Scoped guest operations with unreferenced housekeeping timers. Codex, 2026-10-10. */
import express from 'express';
import { verifyPublicLocationProduct } from '../../platform/subscriptions/products.js';
import supabaseAdmin from '../../platform/data/supabase.js';
import { locationWriteFailure } from '../../platform/locations/locationWriteFailure.js';
import {
    signSessionToken,
    SESSION_DURATION_HOURS, MAX_ORDERS_PER_SESSION
} from '../../lib/session.js';
import { logger, events, trackEvent, trackRPC, maskPhone } from '../../platform/observability/logger.js';

import { requireGuestSession } from './guestSession.js';
import guestOrders from './guestOrders.routes.js';
import { respondGuestReplay, validGuestRetryKey, validGuestRpcResult } from './guestReplay.js';

const router = express.Router();
router.use(guestOrders);

// ================================================================
// ANTI-SPAM PROTECTION LAYER
//
// Priority: Session → Table → IP
// Session-based limits are primary (fair for shared Wi-Fi/NAT).
// IP-based limits are secondary defense (generous thresholds).
// ================================================================

// ────────────────── 1. Per-table cooldown ──────────────────
const TABLE_COOLDOWN_MS = 30_000; // 30 seconds between orders per table
const tableCooldowns = new Map(); // tableId → lastOrderTimestamp

// Cleanup stale entries every 5 minutes
setInterval(() => {
    const now = Date.now();
    for (const [key, timestamp] of tableCooldowns) {
        if (now - timestamp > TABLE_COOLDOWN_MS * 2) {
            tableCooldowns.delete(key);
        }
    }
}, 5 * 60 * 1000).unref();

function checkTableCooldown(tableId) {
    const lastOrder = tableCooldowns.get(tableId);
    if (lastOrder) {
        const elapsed = Date.now() - lastOrder;
        if (elapsed < TABLE_COOLDOWN_MS) {
            const waitSeconds = Math.ceil((TABLE_COOLDOWN_MS - elapsed) / 1000);
            return { allowed: false, waitSeconds };
        }
    }
    return { allowed: true, waitSeconds: 0 };
}

function setTableCooldown(tableId) {
    tableCooldowns.set(tableId, Date.now());
}

// ────────────────── 2. Sliding window rate limiter ──────────────────
// Custom in-memory limiter that supports any key (session, IP, table).
// Uses a sliding window (array of timestamps) for precise counting.
class SlidingWindowLimiter {
    constructor({ windowMs = 60_000, max = 5, name = 'limiter' } = {}) {
        this.windowMs = windowMs;
        this.max = max;
        this.name = name;
        this.windows = new Map(); // key → [timestamp, ...]

        // Cleanup every 2 minutes
        this.cleanup = setInterval(() => {
            const cutoff = Date.now() - this.windowMs * 2;
            for (const [key, timestamps] of this.windows) {
                const valid = timestamps.filter(t => t > cutoff);
                if (valid.length === 0) {
                    this.windows.delete(key);
                } else {
                    this.windows.set(key, valid);
                }
            }
        }, 2 * 60 * 1000);
        // Housekeeping must not keep an idle serverless instance or import check alive.
        this.cleanup.unref();
    }

    check(key) {
        const now = Date.now();
        const cutoff = now - this.windowMs;
        const timestamps = (this.windows.get(key) || []).filter(t => t > cutoff);

        if (timestamps.length >= this.max) {
            const oldest = timestamps[0];
            const retryAfter = Math.ceil((oldest + this.windowMs - now) / 1000);
            return { allowed: false, remaining: 0, retryAfter: Math.max(1, retryAfter) };
        }

        return { allowed: true, remaining: this.max - timestamps.length, retryAfter: 0 };
    }

    hit(key) {
        const now = Date.now();
        const cutoff = now - this.windowMs;
        const timestamps = (this.windows.get(key) || []).filter(t => t > cutoff);
        timestamps.push(now);
        this.windows.set(key, timestamps);
    }
}

// ────────────────── 3. Limiter instances ──────────────────

// Session-based: primary limit for authenticated order requests
const sessionOrderLimiter = new SlidingWindowLimiter({
    windowMs: 60_000,
    max: 5,         // 5 orders/min per session
    name: 'session-order',
});

// IP-based: secondary defense for unauthenticated endpoints
const ipSessionStartLimiter = new SlidingWindowLimiter({
    windowMs: 60_000,
    max: 10,        // 10 session starts/min per IP — allows shared Wi-Fi
    name: 'ip-session',
});

const ipMenuLimiter = new SlidingWindowLimiter({
    windowMs: 60_000,
    max: 30,        // 30 menu fetches/min per IP 
    name: 'ip-menu',
});

const ipGlobalLimiter = new SlidingWindowLimiter({
    windowMs: 60_000,
    max: 60,        // 60 total requests/min per IP — hard ceiling
    name: 'ip-global',
});

// ────────────────── 4. Middleware factories ──────────────────

/** Session-aware rate limiter. Uses sessionId if available, falls back to IP. */
function sessionRateLimit(limiter) {
    return (req, res, next) => {
        const sessionId = req.session?.id;
        const tableId = req.session?.table_id;
        const ip = req.ip || req.connection?.remoteAddress || 'unknown';
        const key = sessionId ? `s:${sessionId}` : `ip:${ip}`;
        const limitType = sessionId ? 'SESSION' : 'IP';

        const result = limiter.check(key);
        if (!result.allowed) {
            logger.warn({
                event: events.RATE_LIMITED, type: limitType,
                sessionId, tableId, ip, limiter: limiter.name,
            }, `Rate limited: ${limitType} ${limiter.name}`);
            trackEvent(events.RATE_LIMITED);
            res.set('Retry-After', String(result.retryAfter));
            return res.status(429).json({
                error: 'RATE_LIMITED',
                type: limitType,
                retryAfter: result.retryAfter,
                message: limitType === 'SESSION'
                    ? `Too many requests. Please wait ${result.retryAfter}s.`
                    : `Too many requests from your network. Please wait ${result.retryAfter}s.`,
            });
        }
        limiter.hit(key);
        next();
    };
}

/** IP-only rate limiter for unauthenticated endpoints. */
function ipRateLimit(limiter) {
    return (req, res, next) => {
        const ip = req.ip || req.connection?.remoteAddress || 'unknown';
        const result = limiter.check(`ip:${ip}`);
        if (!result.allowed) {
            logger.warn({
                event: events.RATE_LIMITED, type: 'IP', ip, limiter: limiter.name,
            }, `Rate limited: IP ${limiter.name}`);
            trackEvent(events.RATE_LIMITED);
            res.set('Retry-After', String(result.retryAfter));
            return res.status(429).json({
                error: 'RATE_LIMITED',
                type: 'IP',
                retryAfter: result.retryAfter,
                message: `Too many requests. Please wait ${result.retryAfter}s.`,
            });
        }
        limiter.hit(`ip:${ip}`);
        next();
    };
}

// 5. Payload size guard
function payloadGuard(req, res, next) {
    const bodySize = JSON.stringify(req.body || {}).length;
    if (bodySize > 20_000) {
        return res.status(413).json({
            error: 'PAYLOAD_TOO_LARGE',
            message: 'Request body is too large',
        });
    }
    next();
}


// ================================================================
// SESSION MIDDLEWARE — validates session token on protected routes
// ================================================================
const requireSession = requireGuestSession(supabaseAdmin, { ordering: true, enforceQuota: false });

// ================================================================
// ROUTES
// ================================================================

// ============================================================
// POST /api/public/restaurant/session/start
//
// Called when customer scans QR code. Creates a new session
// and returns a signed JWT + table info + menu in one call.
// This replaces the old separate table/menu fetch flow.
// ============================================================
router.post('/session/start', ipRateLimit(ipSessionStartLimiter), payloadGuard, async (req, res) => {
    try {
        const { tableId } = req.body;

        // Validate input
        if (!tableId || typeof tableId !== 'string') {
            return res.status(400).json({
                error: 'MISSING_TABLE',
                message: 'tableId is required',
            });
        }

        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(tableId)) {
            return res.status(400).json({
                error: 'INVALID_TABLE',
                message: 'Invalid table identifier',
            });
        }

        // Fetch table + restaurant info
        const { data: table, error: tableError } = await supabaseAdmin
            .from('restaurant_tables')
            .select('*, messes!inner(id, org_id, name, address)')
            .eq('id', tableId)
            .single();

        if (tableError || !table) {
            return res.status(404).json({ error: 'TABLE_NOT_FOUND', message: 'Table not found' });
        }

        // Reject blocked/dirty tables
        if (['blocked', 'dirty', 'maintenance'].includes(table.status)) {
            return res.status(409).json({
                error: 'TABLE_UNAVAILABLE',
                message: `This table is currently ${table.status}`,
            });
        }

        const messId = table.messes.id;
        if (!await verifyPublicLocationProduct(messId, 'restaurant')) return res.status(402).json({ error: 'PRODUCT_INACTIVE', message: 'Restaurant ordering is unavailable' });

        // Close any stale active sessions for this table (max 1 active per table)
        await supabaseAdmin
            .from('table_sessions')
            .update({ is_active: false, closed_at: new Date().toISOString() })
            .eq('table_id', tableId)
            .eq('is_active', true)
            .lt('expires_at', new Date().toISOString());

        // Check if there's already an active non-expired session for this table
        const { data: existingSession } = await supabaseAdmin
            .from('table_sessions')
            .select('id, expires_at, order_count, max_orders')
            .eq('table_id', tableId)
            .eq('is_active', true)
            .gt('expires_at', new Date().toISOString())
            .order('started_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        let sessionId;
        let expiresAt;

        if (existingSession) {
            // Reuse existing active session for this table
            sessionId = existingSession.id;
            expiresAt = existingSession.expires_at;
        } else {
            // Create new session
            expiresAt = new Date(Date.now() + SESSION_DURATION_HOURS * 60 * 60 * 1000).toISOString();

            const { data: newSession, error: sessionErr } = await supabaseAdmin
                .from('table_sessions')
                .insert({
                    table_id: tableId,
                    mess_id: messId,
                    expires_at: expiresAt,
                    is_active: true,
                    order_count: 0,
                    max_orders: MAX_ORDERS_PER_SESSION,
                    ip_address: req.ip || req.connection?.remoteAddress || null,
                })
                .select('id')
                .single();

            if (sessionErr || !newSession) {
                if (locationWriteFailure(sessionErr, res)) return;
                logger.error({ event: events.DB_ERROR, err: sessionErr, tableId }, 'Session creation failed');
                return res.status(500).json({ error: 'SESSION_FAILED', message: 'Could not start session' });
            }
            sessionId = newSession.id;
        }

        // Sign JWT
        const sessionToken = signSessionToken(sessionId, tableId, messId, expiresAt);

        // Fetch menu in the same call (saves a round-trip for the customer)
        const { data: dishes } = await supabaseAdmin
            .from('dishes')
            .select('id, name, category, est_cost_per_portion, image_url, is_veg, prep_time_mins, notes, ar_model_url, ar_ios_model_url')
            .eq('org_id', table.messes.org_id)
            .order('category')
            .order('name');

        const formattedDishes = (dishes || []).map(d => ({
            ...d,
            price: parseFloat(d.est_cost_per_portion || '0'),
        }));

        const eventType = existingSession ? events.SESSION_REUSED : events.SESSION_STARTED;
        logger.info({ event: eventType, sessionId, tableId, messId }, `Session ${existingSession ? 'reused' : 'started'} for table`);
        trackEvent(events.SESSION_STARTED);

        res.status(existingSession ? 200 : 201).json({
            sessionToken,
            expiresAt,
            table: {
                id: table.id,
                tableNumber: table.table_number,
                messId,
                restaurantName: table.messes.name,
                address: table.messes.address,
            },
            menu: { dishes: formattedDishes },
        });
    } catch (err) {
        logger.error({ event: events.DB_ERROR, err }, 'POST /session/start error');
        res.status(500).json({ error: 'SERVER_ERROR', message: 'Failed to start session' });
    }
});


// GET /api/public/restaurant/table/:tableId
router.get('/table/:tableId', async (req, res) => {
    try {
        const { tableId } = req.params;

        const { data: table, error: tableError } = await supabaseAdmin
            .from('restaurant_tables')
            .select('*, messes!inner(id, org_id, name, address)')
            .eq('id', tableId)
            .single();

        if (tableError || !table) return res.status(404).json({ error: 'Table not found' });

        res.json({
            id: table.id,
            tableNumber: table.table_number,
            messId: table.messes.id,
            restaurantName: table.messes.name,
            address: table.messes.address,
        });
    } catch (err) {
        logger.error({ event: events.DB_ERROR, err }, 'Fetch table error');
        res.status(500).json({ error: 'Server error' });
    }
});

// GET /api/public/restaurant/menu/:messId
router.get('/menu/:messId', ipRateLimit(ipMenuLimiter), async (req, res) => {
    try {
        const { messId } = req.params;

        const { data: mess } = await supabaseAdmin
            .from('messes')
            .select('org_id')
            .eq('id', messId)
            .single();

        if (!mess) return res.status(404).json({ error: 'Restaurant not found' });

        // Basic dishes
        const { data: dishes, error: dishesError } = await supabaseAdmin
            .from('dishes')
            .select('id, name, category, est_cost_per_portion, image_url, is_veg, prep_time_mins, notes, ar_model_url, ar_ios_model_url')
            .eq('org_id', mess.org_id)
            .order('category')
            .order('name');
            
        if (dishesError) {
            logger.error({ event: events.DB_ERROR, err: dishesError }, 'Fetch dishes error');
        }
            
        // Variants
        const dishIds = (dishes || []).map(d => d.id);
        let variants = [];
        let modGroups = [];
        let modOptions = [];
        let curRelations = [];
        
        if (dishIds.length > 0) {
            const [vRes, mgRes, moRes, mrRes] = await Promise.all([
                supabaseAdmin.from('dish_variants').select('*').in('dish_id', dishIds),
                supabaseAdmin.from('modifier_groups').select('*').eq('org_id', mess.org_id),
                supabaseAdmin.from('modifier_options').select('*'),
                supabaseAdmin.from('dish_modifier_groups').select('*').in('dish_id', dishIds),
            ]);
            variants = vRes.data || [];
            modGroups = mgRes.data || [];
            modOptions = moRes.data || [];
            curRelations = mrRes.data || [];
        }

        const formattedDishes = (dishes || []).map(d => {
            const dVariants = variants.filter(v => v.dish_id === d.id);
            const myRels = curRelations.filter(r => r.dish_id === d.id);
            const myGroups = modGroups.filter(mg => myRels.some(r => r.group_id === mg.id)).map(mg => {
                const opts = modOptions.filter(mo => mo.group_id === mg.id);
                return { ...mg, options: opts };
            });

            return {
                ...d,
                price: parseFloat(d.est_cost_per_portion || '0'),
                variants: dVariants,
                modifierGroups: myGroups,
            };
        });

        res.json({ dishes: formattedDishes });
    } catch (err) {
        logger.error({ event: events.DB_ERROR, err }, 'Fetch public menu error');
        res.status(500).json({ error: 'Server error' });
    }
});

// ============================================================
// POST /api/public/restaurant/order — Session-authenticated QR order
//
// Protection layers (outermost → innermost):
//   L0. requireSession: JWT verification + DB session check
//   L1. Session-based rate limit: 5 orders/min per session (via SlidingWindowLimiter)
//   L2. Payload size guard: rejects >20KB bodies
//   L3. Input validation: types, lengths, quantity caps
//   L4. Per-table cooldown: 30s between orders per table
//   L5. RPC: server-side price verification + atomic writes
//   L6. Idempotency: prevents duplicate orders on retry
// ============================================================
router.post('/order', requireSession, sessionRateLimit(sessionOrderLimiter), payloadGuard, async (req, res) => {
    try {
        const { items, customerName, customerPhone, idempotencyKey } = req.body;
        if (!validGuestRetryKey(idempotencyKey)) return res.status(400).json({ error: 'INVALID_IDEMPOTENCY_KEY' });

        if ((customerName != null && typeof customerName !== 'string') || (customerPhone != null && typeof customerPhone !== 'string')) return res.status(400).json({ error: 'INVALID_CUSTOMER' });

        // Session provides tableId and messId — no client-supplied tableId needed
        const { table_id: tableId, mess_id: messId, id: sessionId } = req.session;
        if (!await verifyPublicLocationProduct(messId, 'restaurant')) return res.status(402).json({ error: 'PRODUCT_INACTIVE', message: 'Restaurant ordering is unavailable' });

        // ── L3: Input validation ──────────────────────────────
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({
                error: 'MISSING_ITEMS',
                message: 'At least one item is required',
            });
        }

        if (items.length > 50) {
            return res.status(400).json({
                error: 'TOO_MANY_ITEMS',
                message: 'Maximum 50 items per order',
            });
        }

        // Validate each item structure before sending to DB
        for (const item of items) {
            if (!item || typeof item !== 'object' || !item.dishId || typeof item.dishId !== 'string') {
                return res.status(400).json({
                    error: 'INVALID_ITEM',
                    message: 'Each item must have a valid dishId',
                });
            }
            if (!uuidRegex.test(item.dishId)) {
                return res.status(400).json({
                    error: 'INVALID_ITEM',
                    message: 'Invalid dish identifier',
                });
            }
            const qty = Number(item.quantity);
            if (!Number.isInteger(qty) || !/^[0-9]+$/.test(String(item.quantity)) || qty < 1 || qty > 20) {
                return res.status(400).json({
                    error: 'INVALID_QUANTITY',
                    message: `Quantity must be 1-20 per item, got ${item.quantity}`,
                });
            }
        }

        // ── L4: Per-table cooldown ────────────────────────────
        const cooldown = checkTableCooldown(tableId);
        // ── Build clean items payload for RPC ─────────────────
        const cleanItems = items.map(item => ({
            dishId: item.dishId,
            quantity: parseInt(item.quantity, 10),
            variantName: item.variantName || null,
            modifiers: Array.isArray(item.modifiers) ? item.modifiers : [],
            notes: typeof item.notes === 'string' ? item.notes.slice(0, 500) : null,
        }));

        req.guestRequest = {
            items: cleanItems,
            customerName: (customerName || '').trim().slice(0, 200) || 'QR Customer',
            customerPhone: (customerPhone || '').trim().slice(0, 20) || null,
        };

        // ── L5 + L6: Call atomic RPC function ─────────────────
        const { data, error } = await supabaseAdmin.rpc('create_session_qr_order', {
            p_session: sessionId,
            p_items: cleanItems,
            p_customer_name: req.guestRequest.customerName,
            p_customer_phone: req.guestRequest.customerPhone,
            p_key: idempotencyKey || null,
            p_allow_new: cooldown.allowed,
        });

        if (error) {
            if (locationWriteFailure(error, res)) return;
            const msg = error.message || '';
            if (msg.includes('ORDER_REPLAY_CONFLICT')) return res.status(409).json({ error: 'ORDER_REPLAY_CONFLICT' });
            if (msg.includes('SESSION_CLOSED') || msg.includes('SESSION_INVALID')) return res.status(401).json({ error: 'SESSION_CLOSED' });
            if (msg.includes('SESSION_ORDER_LIMIT')) return res.status(403).json({ error: 'SESSION_ORDER_LIMIT' });
            if (msg.includes('TABLE_COOLDOWN')) return res.status(429).json({ error: 'TABLE_COOLDOWN', retryAfter: cooldown.waitSeconds || 30 });
            if (error.code === 'PGRST202' || error.code === '42883') return res.status(503).json({ error: 'ORDER_UNAVAILABLE' });
            if (/INVALID_(VARIANT|MODIFIER|PRICE|ITEMS|LOCATION)/.test(msg)) return res.status(400).json({ error: 'INVALID_ITEMS' });

            if (msg.includes('TABLE_NOT_FOUND')) {
                return res.status(404).json({ error: 'TABLE_NOT_FOUND', message: 'Table does not exist' });
            }
            if (msg.includes('TABLE_MISMATCH')) {
                return res.status(400).json({ error: 'TABLE_MISMATCH', message: 'Table does not belong to this restaurant' });
            }
            if (msg.includes('TABLE_UNAVAILABLE')) {
                return res.status(409).json({ error: 'TABLE_UNAVAILABLE', message: 'This table is not currently accepting orders' });
            }
            if (msg.includes('INVALID_DISH')) {
                return res.status(400).json({ error: 'INVALID_DISH', message: msg.split(': ').pop() });
            }
            if (msg.includes('INVALID_QUANTITY')) {
                return res.status(400).json({ error: 'INVALID_QUANTITY', message: msg.split(': ').pop() });
            }
            if (msg.includes('INVALID_ITEMS')) {
                return res.status(400).json({ error: 'INVALID_ITEMS', message: msg.split(': ').pop() });
            }

            // Unique constraint violation on idempotency_key
            if (error.code === '23505' && msg.includes('idempotency_key')) {
                if (typeof idempotencyKey !== 'string') return res.status(409).json({ error: 'ORDER_REPLAY_SCOPE_CONFLICT' });
                return respondGuestReplay(supabaseAdmin, req, res, { key: idempotencyKey });
            }

            logger.error({ event: events.RPC_ERROR, err: error, tableId, sessionId }, 'create_qr_order RPC error');
            trackEvent(events.RPC_ERROR);
            return res.status(500).json({
                error: 'ORDER_FAILED',
                message: 'Failed to create order. Please try again.',
            });
        }

        if (!validGuestRpcResult(data)) return res.status(503).json({ error: 'ORDER_RESULT_UNAVAILABLE' });
        if (data.deduplicated) return respondGuestReplay(supabaseAdmin, req, res, { orderId: data.order_id });

        // The database committed order, session binding and quota together.
        if (!data.deduplicated) setTableCooldown(tableId);

        // ── Success response ──────────────────────────────────
        if (!data.deduplicated) {
            logger.info({ event: events.ORDER_CREATED, orderId: data.order_id, orderNumber: data.order_number, tableId, sessionId }, `Order #${data.order_number} created`);
            trackEvent(events.ORDER_CREATED);
        }

        const statusCode = data.deduplicated ? 200 : 201;
        res.status(statusCode).json({
            orderId: data.order_id,
            orderNumber: data.order_number,
            status: data.status || 'pending',
            totalAmount: data.total_amount,
            deduplicated: data.deduplicated || false,
        });
    } catch (err) {
        logger.error({ event: events.ORDER_FAILED }, 'POST /order verification unavailable');
        trackEvent(events.ORDER_FAILED);
        res.status(500).json({
            error: 'SERVER_ERROR',
            message: 'An unexpected error occurred. Please try again.',
        });
    }
});

export default router;
