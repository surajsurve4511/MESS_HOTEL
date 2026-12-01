import pino from 'pino';
import { requestLogPath } from './requestPrivacy.js';

// ================================================================
// STRUCTURED LOGGER
//
// Production-grade logging with pino (fastest Node.js logger).
// All log output is JSON in production, pretty-printed in dev.
//
// Usage:
//   import { logger, events } from '../lib/logger.js';
//   logger.info({ event: events.ORDER_CREATED, orderId, tableId }, 'Order created');
//   logger.error({ event: events.ORDER_FAILED, err }, 'RPC failed');
// ================================================================

const isDev = process.env.NODE_ENV !== 'production';

const logger = pino({
    level: process.env.LOG_LEVEL || (isDev ? 'debug' : 'info'),
    // Production: raw JSON to stdout (pipe to log aggregator)
    serializers: {
        err: pino.stdSerializers.err,
        req: (req) => ({
            method: req.method,
            route: requestLogPath(req),
            ip: req.ip || req.connection?.remoteAddress,
        }),
    },
    // Redact sensitive fields
    redact: {
        paths: ['customerPhone', 'metadata.phone', '*.customerPhone', 'authorization', '*.authorization',
            'password', '*.password', 'access_token', '*.access_token', 'refresh_token', '*.refresh_token', 'secret', '*.secret'],
        censor: '[REDACTED]',
    },
});

// ────────────────── EVENT CONSTANTS ──────────────────
const events = {
    // Order lifecycle
    ORDER_CREATED:    'ORDER_CREATED',
    ORDER_CONFIRMED:  'ORDER_CONFIRMED',
    ORDER_REJECTED:   'ORDER_REJECTED',
    ORDER_FAILED:     'ORDER_FAILED',
    ORDER_STATUS:     'ORDER_STATUS_CHANGED',
    ORDER_PAID:       'ORDER_PAID',

    // KOT
    KOT_CREATED:      'KOT_CREATED',
    KOT_STATUS:       'KOT_STATUS_CHANGED',
    KOT_READY:        'KOT_READY',

    // Session
    SESSION_STARTED:  'SESSION_STARTED',
    SESSION_REUSED:   'SESSION_REUSED',
    SESSION_EXPIRED:  'SESSION_EXPIRED',
    SESSION_CLOSED:   'SESSION_CLOSED',

    // System
    RATE_LIMITED:      'RATE_LIMITED',
    RPC_ERROR:        'RPC_ERROR',
    DB_ERROR:         'DB_ERROR',
    INVALID_TRANSITION: 'INVALID_TRANSITION',
    PAYMENT_COMPLETED: 'PAYMENT_COMPLETED',
};

// ────────────────── METRICS TRACKER ──────────────────
// Lightweight in-memory counters. No external dependency.
// Resets on server restart (intentional for simplicity).
const metrics = {
    startedAt: Date.now(),
    requests: { total: 0, errors: 0, byStatus: {} },
    orders: { created: 0, confirmed: 0, rejected: 0, failed: 0, paid: 0 },
    kots: { created: 0, ready: 0 },
    sessions: { started: 0, expired: 0 },
    rpc: { calls: 0, errors: 0, totalMs: 0 },
    rateLimits: { triggered: 0 },
};

function trackRequest(statusCode) {
    metrics.requests.total++;
    const bucket = `${Math.floor(statusCode / 100)}xx`;
    metrics.requests.byStatus[bucket] = (metrics.requests.byStatus[bucket] || 0) + 1;
    if (statusCode >= 400) metrics.requests.errors++;
}

function trackEvent(event) {
    switch (event) {
        case events.ORDER_CREATED:    metrics.orders.created++; break;
        case events.ORDER_CONFIRMED:  metrics.orders.confirmed++; break;
        case events.ORDER_REJECTED:   metrics.orders.rejected++; break;
        case events.ORDER_FAILED:     metrics.orders.failed++; break;
        case events.ORDER_PAID:
        case events.PAYMENT_COMPLETED: metrics.orders.paid++; break;
        case events.KOT_CREATED:      metrics.kots.created++; break;
        case events.KOT_READY:        metrics.kots.ready++; break;
        case events.SESSION_STARTED:  metrics.sessions.started++; break;
        case events.SESSION_EXPIRED:  metrics.sessions.expired++; break;
        case events.RPC_ERROR:        metrics.rpc.errors++; break;
        case events.RATE_LIMITED:     metrics.rateLimits.triggered++; break;
    }
}

function trackRPC(durationMs) {
    metrics.rpc.calls++;
    metrics.rpc.totalMs += durationMs;
}

function getMetrics() {
    const uptimeMs = Date.now() - metrics.startedAt;
    const mem = process.memoryUsage();
    return {
        uptime: {
            ms: uptimeMs,
            human: formatUptime(uptimeMs),
        },
        memory: {
            rss: `${(mem.rss / 1048576).toFixed(1)}MB`,
            heapUsed: `${(mem.heapUsed / 1048576).toFixed(1)}MB`,
            heapTotal: `${(mem.heapTotal / 1048576).toFixed(1)}MB`,
        },
        requests: { ...metrics.requests },
        orders: { ...metrics.orders },
        kots: { ...metrics.kots },
        sessions: { ...metrics.sessions },
        rpc: {
            ...metrics.rpc,
            avgMs: metrics.rpc.calls > 0
                ? (metrics.rpc.totalMs / metrics.rpc.calls).toFixed(1)
                : 0,
        },
        rateLimits: { ...metrics.rateLimits },
    };
}

function formatUptime(ms) {
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${d}d ${h}h ${m}m`;
}

// ────────────────── PHONE MASKING ──────────────────
function maskPhone(phone) {
    if (!phone || phone.length < 4) return '***';
    return '***' + phone.slice(-4);
}

export { logger, events, metrics, trackRequest, trackEvent, trackRPC, getMetrics, maskPhone };
