/** Unit tests for safe imports, DEC-13 cutover and formula-neutralized exports (IMP-06 / PLT-10 / INT-06 / ACC-08 / ACC-30).
 * Antigravity, 2026-11-24. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    sanitizeCsvCell,
    formatCsvRow,
    parseCsvContent,
    FORMULA_TRIGGERS,
    MAX_IMPORT_BYTES,
    MAX_IMPORT_ROWS,
} from '@hospitalityos/contracts/data-transfers';

const f = vi.hoisted(() => ({
    owner: null,
    rpc: vi.fn(),
    site: null,
    claims: vi.fn(),
    subscribers: [],
    profiles: [],
    batches: [],
    exportJobs: [],
    grants: [],
}));

vi.mock('../platform/data/supabase.js', () => ({
    default: {
        rpc: f.rpc,
        auth: {
            getUser: vi.fn(async () => ({
                data: {
                    user: {
                        id: actor,
                        email: 'owner@test.local',
                        email_confirmed_at: '2026-10-01T00:00:00Z',
                        factors: [{ status: 'verified' }],
                    },
                },
                error: null,
            })),
            getClaims: f.claims,
        },
        from(table) {
            const builder = {
                select: () => builder,
                insert: (rows) => ({
                    select: () => ({
                        single: async () => {
                            const row = Array.isArray(rows) ? rows[0] : rows;
                            return { data: { id: crypto.randomUUID(), ...row }, error: null };
                        },
                    }),
                    then: (resolve) => resolve({ data: rows, error: null }),
                }),
                update: (data) => ({
                    eq: () => ({
                        then: (resolve) => resolve({ data, error: null }),
                    }),
                }),
                eq: (col, val) => builder,
                order: () => builder,
                limit: () => builder,
                gt: () => builder,
                gte: () => builder,
                lte: () => builder,
                maybeSingle: async () => {
                    if (table === 'messes') return { data: f.site, error: f.site ? null : { message: 'Not found' } };
                    if (table === 'organizations') return { data: { id: org, owner_id: f.owner }, error: null };
                    if (table === 'profiles') return {
                        data: { id: actor, org_id: org, is_super_admin: false, organizations: { approval_status: 'active' } },
                        error: null,
                    };
                    return { data: null, error: null };
                },
                single: async () => {
                    if (table === 'messes') return { data: f.site, error: f.site ? null : { message: 'Not found' } };
                    if (table === 'organizations') return { data: { id: org, owner_id: f.owner }, error: null };
                    if (table === 'profiles') return {
                        data: { id: actor, org_id: org, is_super_admin: false, organizations: { approval_status: 'active' } },
                        error: null,
                    };
                    return { data: null, error: null };
                },
                then: (resolve) => {
                    if (table === 'subscribers') return resolve({ data: f.subscribers, error: null });
                    if (table === 'user_mess_roles') return resolve({ data: f.grants, error: null });
                    return resolve({ data: [], error: null });
                },
            };
            return builder;
        },
    },
}));

vi.mock('../platform/observability/logger.js', () => ({
    logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
    trackRequest: vi.fn(),
    getMetrics: vi.fn(() => ({})),
}));

import dataTransferRoutes from '../operations/dataTransfers/dataTransfers.routes.js';

const actor = '20000000-0000-4000-8000-000000000001';
const org = '20000000-0000-4000-8000-000000000002';
const locId = '20000000-0000-4000-8000-000000000003';
const batchId = '20000000-0000-4000-8000-000000000004';
const reqKey = '20000000-0000-4000-8000-000000000005';

const validMfaClaims = () => ({
    sub: actor,
    aal: 'aal2',
    amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) - 10 }],
});

async function invoke(method, path, body = {}, userOverride = {}) {
    const req = {
        headers: { authorization: 'Bearer test-token' },
        user: { id: actor, org_id: org, is_super_admin: false, role: 'owner', approval_status: 'active', ...userOverride },
        identity: { id: actor, factors: [{ status: 'verified' }] },
        body,
        params: {},
        method: method.toUpperCase(),
        url: path,
        originalUrl: `/api/data-transfers${path}`,
        ip: '127.0.0.1',
    };

    let responseData = null;
    let statusCode = 200;
    const responseHeaders = {};

    const res = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(data) {
            responseData = data;
            return this;
        },
        setHeader(name, value) {
            responseHeaders[name.toLowerCase()] = value;
            return this;
        },
        set(name, value) {
            responseHeaders[name.toLowerCase()] = value;
            return this;
        },
        write(chunk) {
            if (!responseData) responseData = '';
            responseData += chunk;
        },
        end() {},
    };

    // Match route
    let matched = false;
    for (const layer of dataTransferRoutes.stack) {
        if (!layer.route) continue;
        const routePath = layer.route.path;
        if (!layer.route.methods[method.toLowerCase()]) continue;

        let isMatch = false;
        if (routePath === path) {
            isMatch = true;
        } else if (routePath.includes(':')) {
            const routeParts = routePath.split('/');
            const pathParts = path.split('/');
            if (routeParts.length === pathParts.length) {
                isMatch = true;
                const params = {};
                for (let i = 0; i < routeParts.length; i++) {
                    if (routeParts[i].startsWith(':')) {
                        params[routeParts[i].slice(1)] = pathParts[i];
                    } else if (routeParts[i] !== pathParts[i]) {
                        isMatch = false;
                        break;
                    }
                }
                if (isMatch) req.params = params;
            }
        }

        if (isMatch) {
            matched = true;
            for (const handler of layer.route.stack) {
                let nextCalled = false;
                await handler.handle(req, res, (err) => {
                    nextCalled = true;
                    if (err) throw err;
                });
                if (!nextCalled) break;
            }
            break;
        }
    }

    if (!matched) throw new Error(`No route found for ${method.toUpperCase()} ${path}`);
    return { statusCode, body: responseData, headers: responseHeaders };
}

describe('Formula Injection Neutralization (INT-06 / ACC-30)', () => {
    it('prefixes formula triggers with a single quote', () => {
        expect(sanitizeCsvCell('=1+2')).toBe("'=1+2");
        expect(sanitizeCsvCell('+cmd|calc')).toBe("'+cmd|calc");
        expect(sanitizeCsvCell('-100')).toBe("'-100");
        expect(sanitizeCsvCell('@SUM(A1:A10)')).toBe("'@SUM(A1:A10)");
        expect(sanitizeCsvCell('\tmalicious')).toBe("'\tmalicious");
        expect(sanitizeCsvCell('\rmalicious')).toBe('"\'\rmalicious"');
        expect(sanitizeCsvCell('\nmalicious')).toBe('"\'\nmalicious"');
        expect(sanitizeCsvCell('%DDE_COMMAND')).toBe("'%DDE_COMMAND");
    });

    it('leaves standard numbers and safe strings unaltered', () => {
        expect(sanitizeCsvCell('John Doe')).toBe('John Doe');
        expect(sanitizeCsvCell('9876543210')).toBe('9876543210');
        expect(sanitizeCsvCell('user@example.com')).toBe('user@example.com');
        expect(sanitizeCsvCell(5000)).toBe('5000');
        expect(sanitizeCsvCell(null)).toBe('');
        expect(sanitizeCsvCell(undefined)).toBe('');
    });

    it('escapes quotes and handles cells with commas', () => {
        expect(sanitizeCsvCell('Doe, John')).toBe('"Doe, John"');
        expect(sanitizeCsvCell('He said "Hello"')).toBe('"He said ""Hello"""');
        expect(sanitizeCsvCell('="malicious, command"')).toBe('"\'=""malicious, command"""');
    });

    it('formatCsvRow sanitizes each field and joins with commas', () => {
        const row = ['ID1', '=cmd|calc', 'Safe Name', '@formula', '100'];
        const formatted = formatCsvRow(row);
        expect(formatted).toBe("ID1,'=cmd|calc,Safe Name,'@formula,100");
    });
});

describe('CSV Parser with Bounds (PLT-10)', () => {
    it('parses valid CSV with headers and data rows', () => {
        const csv = `name,phone,email,opening_balance\nAlice,9876543210,alice@test.com,500\nBob,9876543211,,0`;
        const { headers, records } = parseCsvContent(csv);
        expect(headers).toEqual(['name', 'phone', 'email', 'opening_balance']);
        expect(records).toHaveLength(2);
        expect(records[0].name).toBe('Alice');
        expect(records[0].phone).toBe('9876543210');
        expect(records[0].opening_balance).toBe('500');
        expect(records[1].name).toBe('Bob');
        expect(records[1].email).toBe('');
    });

    it('rejects input exceeding max byte limit', () => {
        const bigContent = 'a'.repeat(MAX_IMPORT_BYTES + 10);
        expect(() => parseCsvContent(bigContent)).toThrow('exceeds limit');
    });

    it('rejects input exceeding max row limit', () => {
        const manyRows = 'name,phone\n' + 'Alice,1234567890\n'.repeat(MAX_IMPORT_ROWS + 5);
        expect(() => parseCsvContent(manyRows)).toThrow('exceeds maximum limit');
    });
});

describe('Data Import Preview Endpoint (PLT-10)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        f.owner = actor;
        f.site = { id: locId, org_id: org, is_active: true, lifecycle_state: 'active' };
        f.subscribers = [
            {
                id: 'sub-existing-1',
                profiles: { name: 'Existing User', phone: '9876543210', email: 'existing@test.local' },
            },
        ];
    });

    it('returns preview with valid, invalid, and duplicate rows without writing members', async () => {
        const csv = `name,phone,email,opening_balance
Valid User,9876543212,valid@test.local,250
Existing User,9876543210,existing@test.local,100
,12345,bad-email,-50`;

        const res = await invoke('post', '/preview', {
            messId: locId,
            batchType: 'members',
            csvContent: csv,
            provenance: 'Q4 2026 Paper Register Cutover',
        });

        expect(res.statusCode).toBe(200);
        expect(res.body?.data?.totalRows).toBe(3);
        expect(res.body?.data?.validRows).toBe(1);
        expect(res.body?.data?.duplicateRows).toHaveLength(1);
        expect(res.body?.data?.duplicateRows[0].existingSubscriberId).toBe('sub-existing-1');
        expect(res.body?.data?.invalidRows).toHaveLength(1);
        expect(res.body?.data?.invalidRows[0].errors).toContain('Name is required');
    });

    it('rejects CSV missing required name column', async () => {
        const csv = `phone,email,opening_balance\n9876543210,test@test.local,100`;
        const res = await invoke('post', '/preview', {
            messId: locId,
            batchType: 'members',
            csvContent: csv,
            provenance: 'Test File',
        });

        expect(res.statusCode).toBe(400);
        expect(res.body?.error).toContain("Missing required header: 'name'");
    });
});

describe('Data Import Commit Endpoint (PLT-10 / DEC-13 / ACC-08)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        f.owner = actor;
        f.site = { id: locId, org_id: org, is_active: true, lifecycle_state: 'active' };
        f.claims.mockResolvedValue({ data: { claims: validMfaClaims() }, error: null });
    });

    it('requires recent MFA assurance to commit imports', async () => {
        f.claims.mockResolvedValue({
            data: {
                claims: {
                    sub: actor,
                    aal: 'aal1',
                    amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - 10000 }],
                },
            },
            error: null,
        });

        const res = await invoke('post', '/commit', {
            batchId,
            messId: locId,
            requestKey: reqKey,
            cutoverDate: '2026-11-01',
            provenance: 'Approved Cutover',
            duplicateResolutions: {},
        });

        expect(res.statusCode).toBe(403);
        expect(res.body?.code).toBe('RECENT_MFA_REQUIRED');
        expect(f.rpc).not.toHaveBeenCalled();
    });

    it('calls commit_member_import_batch RPC and returns committed receipt', async () => {
        f.rpc.mockResolvedValueOnce({
            data: {
                batchId,
                status: 'committed',
                totalRows: 10,
                committedRows: 9,
                skippedRows: 1,
                cutoverDate: '2026-11-01',
                replayed: false,
            },
            error: null,
        });

        const res = await invoke('post', '/commit', {
            batchId,
            messId: locId,
            requestKey: reqKey,
            cutoverDate: '2026-11-01',
            provenance: 'Approved Cutover',
            duplicateResolutions: { '2': 'skip' },
        });

        expect(res.statusCode).toBe(200);
        expect(res.body?.data?.status).toBe('committed');
        expect(res.body?.data?.committedRows).toBe(9);
        expect(res.body?.data?.replayed).toBe(false);
        expect(f.rpc).toHaveBeenCalledWith('commit_member_import_batch', expect.objectContaining({
            p_org: org,
            p_actor: actor,
            p_mess: locId,
            p_batch: batchId,
            p_key: reqKey,
            p_cutover_date: '2026-11-01',
        }));
    });

    it('handles idempotent replay cleanly (ACC-08)', async () => {
        f.rpc.mockResolvedValueOnce({
            data: {
                batchId,
                status: 'committed',
                totalRows: 10,
                committedRows: 9,
                skippedRows: 1,
                cutoverDate: '2026-11-01',
                replayed: true,
            },
            error: null,
        });

        const res = await invoke('post', '/commit', {
            batchId,
            messId: locId,
            requestKey: reqKey,
            cutoverDate: '2026-11-01',
            provenance: 'Approved Cutover',
        });

        expect(res.statusCode).toBe(200);
        expect(res.body?.data?.replayed).toBe(true);
    });

    it('rejects non-owner commit attempts under DEC-13', async () => {
        f.rpc.mockResolvedValueOnce({
            data: null,
            error: { message: 'OWNER_REQUIRED' },
        });

        const res = await invoke('post', '/commit', {
            batchId,
            messId: locId,
            requestKey: reqKey,
            cutoverDate: '2026-11-01',
            provenance: 'Approved Cutover',
        });

        expect(res.statusCode).toBe(403);
        expect(res.body?.code).toBe('OWNER_REQUIRED');
    });

    it('rejects commits to closing or inactive locations', async () => {
        f.rpc.mockResolvedValueOnce({
            data: null,
            error: { message: 'LOCATION_NOT_ACTIVE' },
        });

        const res = await invoke('post', '/commit', {
            batchId,
            messId: locId,
            requestKey: reqKey,
            cutoverDate: '2026-11-01',
            provenance: 'Approved Cutover',
        });

        expect(res.statusCode).toBe(409);
        expect(res.body?.code).toBe('LOCATION_NOT_ACTIVE');
    });
});

describe('Data Export Endpoints (INT-06 / ACC-30)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        f.owner = actor;
        f.site = { id: locId, org_id: org, is_active: true, lifecycle_state: 'active' };
    });

    it('creates an export job with expiring token', async () => {
        const res = await invoke('post', '/export', {
            messId: locId,
            exportType: 'members',
        });

        expect(res.statusCode).toBe(200);
        expect(res.body?.data?.exportType).toBe('members');
        expect(res.body?.data?.downloadToken).toBeDefined();
        expect(res.body?.data?.expiresAt).toBeDefined();
    });

    it('enforces manager authority for financial dues exports', async () => {
        f.owner = 'different-owner';
        f.grants = [
            {
                mess_id: locId,
                roles: { org_id: org, is_system: false, name: 'Waiter', permissions: {} },
                messes: { org_id: org },
            },
        ];

        const res = await invoke('post', '/export', {
            messId: locId,
            exportType: 'dues',
        }, { is_super_admin: false });

        expect(res.statusCode).toBe(403);
        expect(res.body?.code).toBe('FORBIDDEN');
    });

    it('rejects expired download tokens with HTTP 410', async () => {
        f.rpc.mockResolvedValueOnce({
            data: null,
            error: { message: 'DOWNLOAD_TOKEN_EXPIRED' },
        });

        const res = await invoke('get', '/exports/download/expired-token-id');
        expect(res.statusCode).toBe(410);
        expect(res.body?.code).toBe('EXPORT_EXPIRED');
    });

    it('rejects invalid download tokens with HTTP 404', async () => {
        f.rpc.mockResolvedValueOnce({
            data: null,
            error: { message: 'DOWNLOAD_TOKEN_INVALID' },
        });

        const res = await invoke('get', '/exports/download/nonexistent-token');
        expect(res.statusCode).toBe(404);
        expect(res.body?.code).toBe('EXPORT_NOT_FOUND');
    });
});
