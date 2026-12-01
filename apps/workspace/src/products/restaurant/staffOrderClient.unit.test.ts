/** Retry, storage, account isolation, and reconciliation tests without a browser. Codex, 2026-10-12. */
import { beforeEach, expect, it, vi } from 'vitest';
import { StaffOrderClient, StaffOrderBusy, StaffOrderInputError, StaleStaffOrderAttempt, staffOrderStorageKey, type StaffOrderAuthority, type StaffOrderDraft, type StaffOrderInput } from './staffOrderClient';

const requestId = '10000000-0000-4000-8000-000000000001';
const anotherRequestId = '10000000-0000-4000-8000-000000000002';
const scope = { userId: 'actor', organizationId: 'org', locationId: '20000000-0000-4000-8000-000000000001' };
const input: StaffOrderInput = {
    messId: scope.locationId, orderType: 'takeaway', tableId: null, customerName: 'Example', customerPhone: null, covers: 1,
    items: [{ dishId: '30000000-0000-4000-8000-000000000001', dishName: 'Soup', variantName: null, quantity: 2, unitPrice: 100, modifiers: [], cookingNotes: 'Less salt' }],
};
const draft: StaffOrderDraft = { ...input, requestId };
const accepted = { requestId, deduplicated: false, order: { id: '40000000-0000-4000-8000-000000000001', orderNumber: 'ORD-007' }, kotNumber: 7 };
const replay = { ...accepted, deduplicated: true };
let values: Map<string, string>;
let storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let authority: StaffOrderAuthority | null;
let transport: ReturnType<typeof vi.fn<typeof fetch>>;
let generateId: ReturnType<typeof vi.fn<() => string>>;
type ClientOptions = ConstructorParameters<typeof StaffOrderClient>[0];
const buildClient = (options: Partial<ClientOptions> = {}) => new StaffOrderClient({ scope, storage: () => storage, authority: () => authority, requestId: generateId, transport, ...options });
const response = (value: unknown, status = 201) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
const saveDraft = () => storage.setItem(staffOrderStorageKey(scope), JSON.stringify(draft));
const pendingReply = () => {
    let resolve!: (value: Response) => void;
    const promise = new Promise<Response>(receive => { resolve = receive; });
    transport.mockReturnValueOnce(promise);
    return resolve;
};

beforeEach(() => {
    values = new Map();
    storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }, removeItem: key => { values.delete(key); } };
    authority = { ...scope, token: 'original-credential', contextKey: 'original-authority' };
    transport = vi.fn<typeof fetch>();
    generateId = vi.fn(() => requestId);
});

it('persists the exact request before its first transmission and verifies the accepted receipt', async () => {
    const client = buildClient();
    transport.mockImplementation(async (_url, options) => {
        expect(JSON.parse(String(options?.body))).toEqual(client.read().draft);
        expect(options?.headers).toMatchObject({ Authorization: 'Bearer original-credential' });
        expect(values.size).toBe(1);
        return response(accepted);
    });
    expect(await client.submit(input)).toEqual(accepted);
    expect(client.read().draft).toBeNull();
    expect(generateId).toHaveBeenCalledTimes(1);
});

it('a lost reply followed by reload retries the identical request and recovers the existing order', async () => {
    const original = buildClient();
    transport.mockRejectedValueOnce(new Error('Connection lost after acceptance')).mockResolvedValueOnce(response(replay, 200));
    await expect(original.submit(input)).rejects.toThrow();
    const saved = original.read().draft;
    original.dispose();
    const reloaded = buildClient();
    expect(reloaded.read().draft).toEqual(saved);
    expect(await reloaded.submit()).toEqual(replay);
    expect(transport.mock.calls[0][1]?.body).toBe(transport.mock.calls[1][1]?.body);
    expect(generateId).toHaveBeenCalledTimes(1);
    expect(reloaded.read().draft).toBeNull();
});

it('a pending request wins over changed input and caller mutations', async () => {
    const client = buildClient();
    transport.mockRejectedValue(new Error('offline'));
    const editable = structuredClone(input);
    await expect(client.submit(editable)).rejects.toThrow();
    editable.items[0].quantity = 8;
    const displayed = client.read().draft!;
    displayed.items[0].cookingNotes = 'Changed summary';
    await expect(client.submit(editable)).rejects.toThrow();
    expect(transport.mock.calls[0][1]?.body).toBe(transport.mock.calls[1][1]?.body);
    expect(client.read().draft?.items[0].quantity).toBe(2);
    expect(client.read().draft?.items[0].cookingNotes).toBe('Less salt');
    expect(generateId).toHaveBeenCalledTimes(1);
});

it('serializes double clicks and cancellation against an in-flight create synchronously', async () => {
    const client = buildClient(), resolve = pendingReply();
    const first = client.submit(input);
    await expect(client.submit(input)).rejects.toBeInstanceOf(StaffOrderBusy);
    await expect(client.cancel()).rejects.toBeInstanceOf(StaffOrderBusy);
    expect(transport).toHaveBeenCalledTimes(1);
    resolve(response(accepted));
    await first;
    expect(client.isBusy).toBe(false);
});

it.each(['userId', 'organizationId', 'locationId', 'token', 'contextKey'] as const)('ignores an accepted result after %s changes and retains the original request', async field => {
    const client = buildClient(), resolve = pendingReply();
    const operation = client.submit(input);
    authority = { ...authority!, [field]: 'different-context' };
    resolve(response(accepted));
    await expect(operation).rejects.toBeInstanceOf(StaleStaffOrderAttempt);
    expect(client.read().draft?.requestId).toBe(requestId);
});

it('ignores an accepted result after unmount even if strict effect setup activates the client again', async () => {
    const client = buildClient(), resolve = pendingReply();
    const operation = client.submit(input);
    client.dispose(); client.activate();
    resolve(response(accepted));
    await expect(operation).rejects.toBeInstanceOf(StaleStaffOrderAttempt);
    expect(client.read().draft?.requestId).toBe(requestId);
});

it('does not send a saved request with a different actor or missing credentials', async () => {
    saveDraft(); const client = buildClient();
    authority = { ...authority!, userId: 'other-actor' };
    await expect(client.submit()).rejects.toBeInstanceOf(StaleStaffOrderAttempt);
    authority = null;
    await expect(client.cancel()).rejects.toBeInstanceOf(StaleStaffOrderAttempt);
    expect(transport).not.toHaveBeenCalled();
    expect(client.read().draft?.requestId).toBe(requestId);
});

it.each(['userId', 'organizationId', 'locationId'] as const)('isolates persistence by %s without losing the original draft', field => {
    saveDraft();
    const changedScope = { ...scope, [field]: 'another' };
    expect(buildClient({ scope: changedScope }).read().draft).toBeNull();
    expect(buildClient().read().draft?.requestId).toBe(requestId);
});

it.each(['{', '{}', JSON.stringify({ ...draft, messId: '20000000-0000-4000-8000-000000000002' })])('malformed or wrong-location storage fails closed without overwriting the record: %s', async raw => {
    storage.setItem(staffOrderStorageKey(scope), raw);
    const client = buildClient();
    expect(client.read().error).toContain('could not be verified');
    await expect(client.submit(input)).rejects.toThrow();
    await expect(client.cancel()).rejects.toThrow();
    expect(storage.getItem(client.storageKey)).toBe(raw);
    expect(transport).not.toHaveBeenCalled();
    expect(generateId).not.toHaveBeenCalled();
});

it('unavailable storage cannot send any request', async () => {
    const client = buildClient({ storage: () => { throw new Error('Storage denied'); } });
    expect(client.read().error).toContain('could not be verified');
    await expect(client.submit(input)).rejects.toThrow();
    expect(transport).not.toHaveBeenCalled();
});

it.each(['throw', 'silent failure'])('a storage write %s prevents first transmission', async mode => {
    storage.setItem = () => { if (mode === 'throw') throw new Error('Quota exceeded'); };
    await expect(buildClient().submit(input)).rejects.toThrow();
    expect(transport).not.toHaveBeenCalled();
});

it.each([400, 401, 403, 409, 422, 500])('HTTP %s never discards the request, even with a claimed safe error', async status => {
    const client = buildClient();
    transport.mockResolvedValue(response({ error: 'Table is unavailable', outcome: 'not_created' }, status));
    await expect(client.submit(input)).rejects.toThrow('Table is unavailable');
    expect(client.read().draft?.requestId).toBe(requestId);
});

it.each([
    [{}, 201], [{ ...accepted, requestId: anotherRequestId }, 201], [{ ...accepted, order: {} }, 201],
    [replay, 201], [accepted, 200], [accepted, 202],
] as const)('malformed, unbound, or inconsistent acceptance cannot clear a request (%j, %i)', async (value, status) => {
    const client = buildClient(); transport.mockResolvedValue(response(value, status));
    await expect(client.submit(input)).rejects.toThrow();
    expect(client.read().draft?.requestId).toBe(requestId);
});

it('a truncated JSON response remains recoverable', async () => {
    const client = buildClient(); transport.mockResolvedValue(new Response('{', { status: 201 }));
    await expect(client.submit(input)).rejects.toThrow();
    expect(client.read().draft?.requestId).toBe(requestId);
});

it('a verified cancellation restores the exact draft and allows deliberate edits with a new identity', async () => {
    saveDraft(); const client = buildClient();
    transport.mockResolvedValueOnce(response({ requestId, canceled: true }, 200));
    const cancellation = await client.cancel();
    expect(cancellation).toEqual({ result: { requestId, canceled: true }, draft });
    expect(client.read().draft).toBeNull();
    expect(transport.mock.calls[0][0]).toContain('/restaurant/orders/request/cancel');
    expect(JSON.parse(String(transport.mock.calls[0][1]?.body))).toEqual({ messId: input.messId, requestId });
    generateId.mockReturnValueOnce(anotherRequestId);
    transport.mockResolvedValueOnce(response({ ...accepted, requestId: anotherRequestId }));
    await client.submit({ ...input, covers: 3 });
    expect(JSON.parse(String(transport.mock.calls[1][1]?.body))).toMatchObject({ requestId: anotherRequestId, covers: 3 });
});

it('cancellation that finds an existing order returns its receipt instead of an editable cancellation', async () => {
    saveDraft(); const client = buildClient();
    transport.mockResolvedValue(response({ requestId, canceled: false, receipt: replay }, 200));
    const outcome = await client.cancel();
    expect(outcome.result).toEqual({ requestId, canceled: false, receipt: replay });
    expect(client.read().draft).toBeNull();
});

it.each([
    { requestId: anotherRequestId, canceled: true }, { requestId, canceled: false },
    { requestId, canceled: false, receipt: { ...replay, requestId: anotherRequestId } },
    { requestId, canceled: false, receipt: accepted },
])('unverified cancellation keeps the original request (%j)', async result => {
    saveDraft(); const client = buildClient(); transport.mockResolvedValue(response(result, 200));
    await expect(client.cancel()).rejects.toThrow();
    expect(client.read().draft?.requestId).toBe(requestId);
});

it('a lost cancellation reply remains pending for the same cancellation retry', async () => {
    saveDraft(); const client = buildClient();
    transport.mockRejectedValueOnce(new Error('Lost cancellation reply')).mockResolvedValueOnce(response({ requestId, canceled: true }, 200));
    await expect(client.cancel()).rejects.toThrow();
    expect(client.read().draft?.requestId).toBe(requestId);
    await client.cancel();
    expect(transport.mock.calls[0][1]?.body).toBe(transport.mock.calls[1][1]?.body);
});

it('a cancellation response after a credential change cannot clear storage', async () => {
    saveDraft(); const client = buildClient(), resolve = pendingReply();
    const operation = client.cancel(); authority = { ...authority!, token: 'next-credential' };
    resolve(response({ requestId, canceled: true }, 200));
    await expect(operation).rejects.toBeInstanceOf(StaleStaffOrderAttempt);
    expect(client.read().draft?.requestId).toBe(requestId);
});

it.each(['throw before delete', 'delete then throw', 'read fails after delete'])('verified acceptance stays successful when storage cleanup has a %s', async mode => {
    const client = buildClient();
    transport.mockResolvedValue(response(accepted));
    storage.removeItem = key => {
        if (mode === 'throw before delete') throw new Error('Remove denied');
        values.delete(key);
        if (mode === 'delete then throw') throw new Error('Deleted before error');
        storage.getItem = () => { throw new Error('Read denied after delete'); };
    };
    expect(await client.submit(input)).toEqual(accepted);
    if (mode === 'throw before delete') expect(client.read().draft?.requestId).toBe(requestId);
    if (mode === 'delete then throw') expect(client.read().draft).toBeNull();
    if (mode === 'read fails after delete') expect(client.read().error).toContain('could not be verified');
});

it('verified cancellation stays known when deletion succeeds before storage throws', async () => {
    saveDraft(); const client = buildClient();
    transport.mockResolvedValue(response({ requestId, canceled: true }, 200));
    storage.removeItem = key => { values.delete(key); throw new Error('Storage failed after deletion'); };
    expect((await client.cancel()).result.canceled).toBe(true);
    expect(client.read().draft).toBeNull();
});

it('cleanup never deletes a different request that replaced the saved record', async () => {
    const client = buildClient(), resolve = pendingReply();
    const operation = client.submit(input);
    storage.setItem(client.storageKey, JSON.stringify({ ...draft, requestId: anotherRequestId }));
    resolve(response(accepted));
    expect(await operation).toEqual(accepted);
    expect(client.read().draft?.requestId).toBe(anotherRequestId);
});

it.each([
    { ...input, covers: 1000 }, { ...input, customerName: 'x'.repeat(201) },
    { ...input, customerPhone: 'x'.repeat(51) }, { ...input, items: [] },
    { ...input, items: [{ ...input.items[0], quantity: 100 }] },
    { ...input, items: [{ ...input.items[0], cookingNotes: 'x'.repeat(501) }] },
])('invalid editable input is rejected before transmission or persistence', async invalid => {
    const client = buildClient();
    await expect(client.submit(invalid)).rejects.toBeInstanceOf(StaffOrderInputError);
    expect(transport).not.toHaveBeenCalled();
    expect(client.read().draft).toBeNull();
});

it('saves an offline request without transmission and later reuses its exact identity', async () => {
    const client = buildClient();
    const saved = client.saveOffline(input);
    expect(transport).not.toHaveBeenCalled();
    expect(client.read().draft).toEqual(saved);
    const reloaded = buildClient(); transport.mockResolvedValueOnce(response(accepted));
    await reloaded.submit();
    expect(JSON.parse(String(transport.mock.calls[0][1]?.body))).toEqual(saved);
    expect(generateId).toHaveBeenCalledTimes(1);
});
it('offline saving never replaces an unresolved order request with edited input', () => {
    const client = buildClient(); const original = client.saveOffline(input);
    expect(client.saveOffline({ ...input, covers: 2 })).toEqual(original);
    expect(transport).not.toHaveBeenCalled(); expect(generateId).toHaveBeenCalledTimes(1);
});
it('rejects an invalid offline draft before storage or network activity', () => {
    const client = buildClient(); expect(() => client.saveOffline({ ...input, items: [] })).toThrow();
    expect(values.size).toBe(0); expect(transport).not.toHaveBeenCalled();
});
it('cannot save an offline request under a different account', () => {
    const client = buildClient(); authority = { ...authority!, userId: 'other' };
    expect(() => client.saveOffline(input)).toThrow(); expect(values.size).toBe(0); expect(transport).not.toHaveBeenCalled();
});
