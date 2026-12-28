import {startMealSessionWorker} from './products/mess/sessionWorker.js';
import {startBillingWorker} from './platform/subscriptions/billing.routes.js';
import {startOutboxWorker} from './platform/jobs/outboxWorker.js';
import {correlationMiddleware} from './platform/jobs/correlation.js';
import {errorSanitizerMiddleware} from './platform/jobs/errorSanitizer.js';
import {idempotencyMiddleware} from './platform/jobs/idempotency.js';
/** Shared Express API and explicit hosted startup configuration. Codex, 2026-10-10. */
import express from 'express';
import cors from 'cors';
import { resolveCorsOrigins, resolveLocalApp } from './platform/security/corsOrigins.js';
import { isIdentityContextRead } from './platform/security/identityRateLimit.js';
import { rateLimitIdentity } from './platform/security/rateLimitIdentity.js';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import dotenv from 'dotenv';
import supabaseAdmin from './platform/data/supabase.js';
import { logger, trackRequest, getMetrics } from './platform/observability/logger.js';
import { requestLogPath } from './platform/observability/requestPrivacy.js';
import authRoutes from './platform/identity/auth.routes.js';
import dashboardRoutes from './operations/reporting/dashboard.routes.js';
import messRoutes from './platform/locations/locations.routes.js';
import dishRoutes from './operations/menu/dishes.routes.js';
import ingredientRoutes from './operations/inventory/ingredients.routes.js';
import menuPlanningRoutes from './products/mess/menu.routes.js';
import taskRoutes from './operations/staff/tasks.routes.js';
import workerRoutes from './operations/staff/workers.routes.js';
import uploadRoutes from './operations/menu/upload.routes.js';
import inventoryRoutes from './operations/inventory/inventory.routes.js';
import restaurantInventoryRoutes from './operations/inventory/restaurantInventory.routes.js';
import supplierRoutes from './operations/inventory/suppliers.routes.js';
import subscriberRoutes from './products/mess/members.routes.js';
import mealSessionRoutes from './products/mess/sessions.routes.js';
import memberStatementRoutes from './products/mess/statements.routes.js';
import attendanceRoutes from './products/mess/attendance.routes.js';
import billingRoutes from './products/mess/billing.routes.js';
import fixedContractRoutes from './products/mess/fixedContracts.routes.js';
import saasBillingRoutes from './platform/subscriptions/billing.routes.js';
import productRoutes from './platform/subscriptions/products.routes.js';
import teamRoutes from './platform/team/team.routes.js';
import invitationRoutes from './platform/team/invitations.routes.js';
import { staffRouter as roomServiceRoutes, guestRouter as stayGuestRoutes } from './products/room-service/routes.js';
import { requireProduct, requireAnyProduct } from './platform/subscriptions/products.js';
import analyticsRoutes from './operations/reporting/analytics.routes.js';
import transportRoutes from './operations/dispatch/transport.routes.js';
import posRoutes from './operations/ordering/pos.routes.js';
import kdsRoutes from './operations/ordering/kitchen.routes.js';
import tabsRoutes from './operations/ordering/tabs.routes.js';
import publicRoutes from './operations/ordering/public.routes.js';
import publicRestaurantRoutes from './products/restaurant/guest.routes.js';
import globalRoutes from './operations/reporting/global.routes.js';
import restaurantPrintRoutes from './operations/printing/restaurantPrint.routes.js';
import restaurantRoutes from './products/restaurant/staff.routes.js';
import superAdminRoutes from './platform/admin/admin.routes.js';
import dataTransferRoutes from './operations/dataTransfers/dataTransfers.routes.js';
import { authenticateToken } from './platform/identity/auth.routes.js';
import { requireRole, requireActiveOrg, requireSuperAdmin } from './platform/security/security.js';

// Hosted startup must not silently load credentials from an accidentally packaged .env.
if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) dotenv.config({ quiet: true });

const app = express();
const PORT = process.env.PORT || 3001;

// Serverless URL normalization: preserve full /api request path if rewritten by host
app.use((req, res, next) => {
    let url = req.url || '';
    const forwardedUri = req.headers['x-forwarded-uri'];
    if (forwardedUri && typeof forwardedUri === 'string' && forwardedUri.startsWith('/api')) {
        url = forwardedUri;
    } else {
        const matchedPath = req.headers['x-matched-path'];
        if (matchedPath && typeof matchedPath === 'string' && matchedPath.startsWith('/api') && !matchedPath.startsWith('/api/index.js')) {
            const queryIndex = url.indexOf('?');
            const query = queryIndex !== -1 ? url.slice(queryIndex) : '';
            url = matchedPath.includes('?') ? matchedPath : `${matchedPath}${query}`;
        }
    }
    while (url.startsWith('/api/api/')) {
        url = '/api/' + url.slice('/api/api/'.length);
    }
    if (url === '/api/api') {
        url = '/api';
    }
    if (!url.startsWith('/api')) {
        url = '/api' + (url.startsWith('/') ? url : '/' + url);
    }
    if (url === '/api/index.js' || url === '/api/index.js/') {
        url = '/api';
    } else if (url.startsWith('/api/index.js/')) {
        url = '/api/' + url.slice('/api/index.js/'.length);
    } else if (url.startsWith('/api/index.js?')) {
        url = '/api' + url.slice('/api/index.js'.length);
    }
    req.url = url;
    next();
});

// Middleware
app.use(correlationMiddleware);
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } })); // Secure HTTP headers
// Validate structured inputs at route boundaries; preserve JSON text verbatim.

// CORS — configurable via CORS_ORIGINS env var (comma-separated), with dev defaults
const localApp = resolveLocalApp(process.env);
const isHosted = Boolean(process.env.VERCEL) || (process.env.NODE_ENV === 'production' && !localApp);
const corsOrigins = resolveCorsOrigins(process.env.CORS_ORIGINS, isHosted);
app.use(cors({ origin: corsOrigins, credentials: true }));

// Mount Razorpay webhook BEFORE express.json() because webhook signature
// verification requires the raw body. checkout + verify are auth-protected inside the router.
app.use('/api/saas-billing', saasBillingRoutes);

app.use(express.json({ limit: '1mb' }));
app.use(idempotencyMiddleware());

// Request logging middleware — tracks method, route, status, response time
app.use((req, res, next) => {
    const start = Date.now();
    const originalEnd = res.end;
    res.end = function (...args) {
        const duration = Date.now() - start;
        trackRequest(res.statusCode);
        // Skip noisy polling/health requests in dev
        const skip = req.url === '/api/health' || req.url.includes('/api/config');
        if (!skip) {
            const route = requestLogPath(req);
            const logData = {
                method: req.method,
                route,
                correlationId: req.correlationId,
                status: res.statusCode,
                ms: duration,
                ip: req.ip || req.connection?.remoteAddress,
            };
            if (res.statusCode >= 500) {
                logger.error(logData, `${req.method} ${route} ${res.statusCode} ${duration}ms`);
            } else if (res.statusCode >= 400) {
                logger.warn(logData, `${req.method} ${route} ${res.statusCode} ${duration}ms`);
            } else if (duration > 2000) {
                logger.warn(logData, `SLOW ${req.method} ${route} ${duration}ms`);
            } else {
                logger.info(logData, `${req.method} ${route} ${res.statusCode} ${duration}ms`);
            }
        }
        originalEnd.apply(res, args);
    };
    next();
});

// Rate limiting
const globalLimiter = rateLimit({
    keyGenerator: req => rateLimitIdentity(req),
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 1000, // 1000 requests per 15 min per IP (generous for dev + dashboard polling)
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' },
});

const authLimiter = rateLimit({
    keyGenerator: req => rateLimitIdentity(req),
    windowMs: 15 * 60 * 1000,
    max: 20, // 20 login/register attempts per 15 min per IP
    skip: isIdentityContextRead, // Still covered by globalLimiter and identity verification.
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts, please try again later.' },
});

const publicLimiter = rateLimit({
    keyGenerator: req => rateLimitIdentity(req),
    windowMs: 15 * 60 * 1000,
    max: 300, // 300/15min per IP — generous for shared Wi-Fi; session-based limits in publicQR.js handle real abuse
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' },
});

app.use('/api/', globalLimiter);

// Root API status endpoint
app.get(['/api', '/api/', '/api/index.js'], (req, res) => {
    res.json({ status: 'ok', name: 'HospitalityOS API', health: '/api/health' });
});

// Health check — basic
app.get('/api/health', async (req, res) => {
    try {
        const { data, error } = await supabaseAdmin.from('organizations').select('id').limit(1);
        if (error) throw error;
        res.json({ status: 'ok', time: new Date().toISOString(), database: 'connected' });
    } catch (err) {
        res.status(503).json({ status: 'error', message: 'Database health could not be verified.' });
    }
});

// System metrics — full observability dashboard endpoint
app.get('/api/system/health', authenticateToken, (req, res) => {
    res.json({
        status: 'ok',
        time: new Date().toISOString(),
        ...getMetrics(),
    });
});

// Returns system configuration including the network IP for QR generation
import os from 'os';
app.get('/api/config', (req, res) => {
    let ip = process.env.NETWORK_IP || process.env.HOST_IP || '';
    if (!ip) {
        const nets = os.networkInterfaces();
        const candidates = [];
        for (const name of Object.keys(nets)) {
            // Skip virtual, docker, loopback and bridge interfaces
            if (
                name.startsWith('docker') ||
                name.startsWith('veth') ||
                name.startsWith('br-') ||
                name.startsWith('vmnet') ||
                name.startsWith('lo')
            ) {
                continue;
            }
            for (const net of nets[name]) {
                if (net.family === 'IPv4' && !net.internal) {
                    candidates.push({ name, address: net.address });
                }
            }
        }

        // Prioritize wireless (wl*) and ethernet (en*, eth*) interfaces
        candidates.sort((a, b) => {
            const isA_Pref = /^(wl|en|eth)/.test(a.name);
            const isB_Pref = /^(wl|en|eth)/.test(b.name);
            if (isA_Pref && !isB_Pref) return -1;
            if (!isA_Pref && isB_Pref) return 1;
            return 0;
        });

        if (candidates.length > 0) {
            ip = candidates[0].address;
        } else {
            // Fallback: search all interfaces for the first non-internal IPv4
            for (const name of Object.keys(nets)) {
                let found = false;
                for (const net of nets[name]) {
                    if (net.family === 'IPv4' && !net.internal) {
                        ip = net.address;
                        found = true;
                        break;
                    }
                }
                if (found) break;
            }
        }
    }
    res.json({ networkIp: ip || 'localhost' });
});

// Routes
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/v1/identity', authLimiter, authRoutes);
app.use('/api/products', authenticateToken, requireActiveOrg, productRoutes);
app.use('/api/team', authenticateToken, requireActiveOrg, teamRoutes);
app.use('/api/team-invitations', authLimiter, invitationRoutes);
app.use('/api/room-service', authenticateToken, requireActiveOrg, roomServiceRoutes);
app.use('/api/stay', publicLimiter, stayGuestRoutes);
app.use('/api/public', publicLimiter, publicRoutes);
app.use('/api/public/restaurant', publicLimiter, publicRestaurantRoutes);

app.use('/api/admin', authenticateToken, requireSuperAdmin, superAdminRoutes);
app.use('/api/dashboard', authenticateToken, requireActiveOrg, requireProduct('mess'), dashboardRoutes);
// Pending owners may configure locations, but operational routes still require active approval.
app.use('/api/messes', authenticateToken, messRoutes);
app.use('/api/v1/locations', authenticateToken, messRoutes);
app.use('/api/dishes', authenticateToken, requireActiveOrg, requireAnyProduct(['mess', 'restaurant']), dishRoutes);
app.use('/api/ingredients', authenticateToken, requireActiveOrg, requireAnyProduct(['mess', 'restaurant']), ingredientRoutes);
app.use('/api/menu', authenticateToken, requireActiveOrg, requireProduct('mess'), menuPlanningRoutes);
app.use('/api/tasks', authenticateToken, requireActiveOrg, taskRoutes);
app.use('/api/workers', authenticateToken, requireActiveOrg, workerRoutes);
app.use('/api/upload', authenticateToken, requireActiveOrg, requireAnyProduct(['mess', 'restaurant']), uploadRoutes);
app.use('/api/inventory', authenticateToken, requireActiveOrg, inventoryRoutes);
app.use('/api/restaurant-inventory', authenticateToken, requireActiveOrg, requireProduct('restaurant'), restaurantInventoryRoutes);
app.use('/api/suppliers', authenticateToken, requireActiveOrg, supplierRoutes);
app.use('/api/subscribers', authenticateToken, requireActiveOrg, requireProduct('mess'), subscriberRoutes);
app.use('/api/v1/mess/sessions', authenticateToken, requireActiveOrg, requireProduct('mess'), mealSessionRoutes);
app.use('/api/v1/mess/members', authenticateToken, requireActiveOrg, requireProduct('mess'), memberStatementRoutes);
app.use('/api/mess/sessions', authenticateToken, requireActiveOrg, requireProduct('mess'), mealSessionRoutes);
app.use('/api/mess/members', authenticateToken, requireActiveOrg, requireProduct('mess'), memberStatementRoutes);
app.use('/api/attendance', authenticateToken, requireActiveOrg, requireProduct('mess'), attendanceRoutes);
app.use('/api/billing', authenticateToken, requireActiveOrg, requireProduct('mess', { isCloseout: true }), requireRole('admin', 'owner', 'manager'), billingRoutes);
app.use('/api/v1/mess/contracts', authenticateToken, requireActiveOrg, requireProduct('mess', { isCloseout: true }), requireRole('admin', 'owner', 'manager'), fixedContractRoutes);
app.use('/api/analytics', authenticateToken, requireActiveOrg, requireProduct('mess'), analyticsRoutes);
app.use('/api/pos', authenticateToken, requireActiveOrg, requireProduct('restaurant'), posRoutes);
app.use('/api/tabs', authenticateToken, requireActiveOrg, requireProduct('restaurant'), tabsRoutes);
app.use('/api/kds', authenticateToken, requireActiveOrg, requireProduct('restaurant'), kdsRoutes);
app.use('/api/global', authenticateToken, requireActiveOrg, requireRole('admin', 'owner'), globalRoutes);
app.use('/api/transport', authenticateToken, requireActiveOrg, requireRole('admin', 'owner', 'manager'), transportRoutes);
app.use('/api/restaurant', authenticateToken, requireActiveOrg, requireProduct('restaurant'), restaurantPrintRoutes);
app.use('/api/restaurant', authenticateToken, requireActiveOrg, requireProduct('restaurant'), restaurantRoutes);
app.use('/api/data-transfers', dataTransferRoutes);

// Global Error Sanitizer Middleware (INT-01 / INT-02 / ACC-30)
app.use(errorSanitizerMiddleware);

// Start server
if (process.env.NODE_ENV !== 'test' && !process.env.VERCEL) {
    startBillingWorker();
    startMealSessionWorker();
    startOutboxWorker();
    const host = localApp ? '127.0.0.1' : '0.0.0.0';
    app.listen(PORT, host, () => {
        logger.info({ port: PORT }, `🚀 MessMaster API running on http://${host}:${PORT}`);
        logger.info({ endpoint: `/api/health` }, `📡 Health check: http://localhost:${PORT}/api/health`);
        logger.info({ endpoint: `/api/system/health` }, `📊 System metrics: http://localhost:${PORT}/api/system/health`);
    });
}

export default app;
