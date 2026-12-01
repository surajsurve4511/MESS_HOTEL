/** Preserve staff order requests across same-tab reloads and verify recovery receipts. Codex, 2026-10-12. */
import { z } from 'zod';
import { restaurantStaffOrderResultSchema, restaurantStaffOrderCancellationSchema } from '@hospitalityos/contracts/restaurant-actions';
import { API_BASE } from '../../lib/apiBase';

const modifierSchema = z.object({
    groupId: z.uuid().optional(), optionId: z.uuid().optional(), name: z.string().max(200), price: z.number().finite(),
}).strict();
const staffOrderDraftSchema = z.object({
    requestId: z.uuid(), messId: z.uuid(), orderType: z.enum(['dine_in', 'takeaway', 'delivery']),
    tableId: z.uuid().nullable(), customerName: z.string().max(200).nullable(), customerPhone: z.string().max(50).nullable(),
    covers: z.number().int().positive().max(999),
    items: z.array(z.object({
        dishId: z.uuid(), dishName: z.string().max(200), variantName: z.string().max(200).nullable(),
        quantity: z.number().int().positive().max(99), unitPrice: z.number().finite().nonnegative(),
        modifiers: z.array(modifierSchema).max(50), cookingNotes: z.string().max(500).nullable(),
    }).strict()).min(1).max(50),
}).strict();

export type StaffOrderDraft = z.infer<typeof staffOrderDraftSchema>;
export type StaffOrderInput = Omit<StaffOrderDraft, 'requestId'>;
export interface StaffOrderScope { userId: string; organizationId: string; locationId: string }
export interface StaffOrderAuthority extends StaffOrderScope { token: string; contextKey: string }
export type StaffOrderPending = { draft: StaffOrderDraft | null; error: null } | { draft: null; error: string };
interface StaffOrderClientOptions {
    scope: StaffOrderScope;
    storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
    authority: () => StaffOrderAuthority | null;
    requestId?: () => string;
    transport?: typeof fetch;
}
interface Attempt { authority: StaffOrderAuthority; generation: number }
const STORAGE_ERROR = 'The saved order request could not be verified. Keep this tab open and check existing orders before requesting support.';
const UNKNOWN_OUTCOME = 'Order outcome is unknown. Retry the same order, or cancel the pending request to check whether it was created.';

/** Signals a response that belongs to a previous account, credential, location, or mount. */
export class StaleStaffOrderAttempt extends Error {}
/** A second click may not start another network action while the first is unresolved. */
export class StaffOrderBusy extends Error {}
/** A bounded server explanation remains ambiguous; it never authorizes clearing persistence. */
export class StaffOrderResponseError extends Error {}
/** Local validation completed before any request was sent. */
export class StaffOrderInputError extends Error {}

/** Session storage isolates independent tabs while retaining requests through same-tab reloads. */
export function staffOrderStorageKey(scope: StaffOrderScope) {
    return `hos:staff-order:v1:${JSON.stringify([scope.userId, scope.organizationId, scope.locationId])}`;
}

/** Owns persisted request reuse; errors never discard a pending request or invent a replacement key. */
export class StaffOrderClient {
    private busy = false;
    private active = true;
    private generation = 0;
    private readonly options: StaffOrderClientOptions;
    readonly storageKey: string;

    constructor(options: StaffOrderClientOptions) {
        this.options = options;
        this.storageKey = staffOrderStorageKey(options.scope);
    }

    /** Enable this mount; disposal invalidates every earlier asynchronous attempt. */
    activate() { this.active = true; }
    /** Retain storage while rejecting work completed after this workspace unmounts. */
    dispose() { this.active = false; this.generation += 1; }
    /** Includes synchronous serialization, before React can render a disabled button. */
    get isBusy() { return this.busy; }

    /** Read and validate without deleting malformed or inaccessible persisted content. */
    read(): StaffOrderPending {
        try { return { draft: this.readDraft(), error: null }; }
        catch { return { draft: null, error: STORAGE_ERROR }; }
    }

    /** Capture identity and credentials without storing either the credential or its hash. */
    capture(): StaffOrderAuthority {
        const authority = this.options.authority();
        if (!this.active || !authority?.token || !this.sameScope(authority)) throw new StaleStaffOrderAttempt('Sign in to the original account and location to resolve this order.');
        return { ...authority };
    }

    /** Whether a UI may consume this attempt's result in its original authenticated mount. */
    isCurrent(authority: StaffOrderAuthority) {
        const current = this.options.authority();
        return this.active && !!current && this.sameScope(current) && current.token === authority.token && current.contextKey === authority.contextKey;
    }

    /** Save an exact scoped request without network I/O; reconcile explicitly after reconnecting. */
    saveOffline(input: StaffOrderInput) {
        this.begin();
        try { return this.prepare(input); }
        finally { this.busy = false; }
    }

    /** Persist once before transmission; an existing request always wins over supplied edits. */
    async submit(input?: StaffOrderInput) {
        const attempt = this.begin();
        try {
            const draft = this.prepare(input);
            const response = await this.post('/restaurant/orders', draft, attempt);
            const receipt = restaurantStaffOrderResultSchema.parse(response.value);
            if (receipt.requestId !== draft.requestId || ![200, 201].includes(response.status) || receipt.deduplicated !== (response.status === 200)) throw new Error(UNKNOWN_OUTCOME);
            this.complete(draft, attempt);
            return receipt;
        } finally { this.busy = false; }
    }

    /** Server reconciliation either fences this request forever or returns its existing order. */
    async cancel() {
        const attempt = this.begin();
        try {
            const draft = this.readDraft();
            if (!draft) throw new Error('There is no saved order request to cancel.');
            const response = await this.post('/restaurant/orders/request/cancel', { messId: draft.messId, requestId: draft.requestId }, attempt);
            const result = restaurantStaffOrderCancellationSchema.parse(response.value);
            if (response.status !== 200 || result.requestId !== draft.requestId || (!result.canceled && (result.receipt.requestId !== draft.requestId || !result.receipt.deduplicated))) throw new Error(UNKNOWN_OUTCOME);
            this.complete(draft, attempt);
            return { result, draft };
        } finally { this.busy = false; }
    }

    private sameScope(value: StaffOrderScope) {
        const scope = this.options.scope;
        return value.userId === scope.userId && value.organizationId === scope.organizationId && value.locationId === scope.locationId;
    }

    private readDraft() {
        const value = this.options.storage().getItem(this.storageKey);
        if (value === null) return null;
        const draft = staffOrderDraftSchema.parse(JSON.parse(value));
        if (draft.messId !== this.options.scope.locationId) throw new Error(STORAGE_ERROR);
        return draft;
    }

    private prepare(input?: StaffOrderInput) {
        const pending = this.readDraft();
        if (pending) return pending;
        if (!input) throw new Error('There is no saved order request to retry.');
        const parsed = staffOrderDraftSchema.safeParse({ ...input, requestId: (this.options.requestId ?? (() => crypto.randomUUID()))() });
        if (!parsed.success) throw new StaffOrderInputError('Review order details: use at most 50 items, quantities up to 99, and notes up to 500 characters.');
        const draft = parsed.data;
        if (draft.messId !== this.options.scope.locationId) throw new Error(STORAGE_ERROR);
        const storage = this.options.storage(), value = JSON.stringify(draft);
        storage.setItem(this.storageKey, value);
        if (storage.getItem(this.storageKey) !== value) throw new Error(STORAGE_ERROR);
        return draft;
    }

    private begin(): Attempt {
        if (this.busy) throw new StaffOrderBusy('An order request is already in progress.');
        const authority = this.capture();
        this.busy = true;
        return { authority, generation: this.generation };
    }

    private assertCurrent(attempt: Attempt) {
        if (attempt.generation !== this.generation || !this.isCurrent(attempt.authority)) throw new StaleStaffOrderAttempt('The order request belongs to an earlier session.');
    }

    private async post(path: string, body: unknown, attempt: Attempt) {
        this.assertCurrent(attempt);
        const response = await (this.options.transport ?? fetch)(`${API_BASE}${path}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${attempt.authority.token}` }, body: JSON.stringify(body),
        });
        const value: unknown = await response.json();
        this.assertCurrent(attempt);
        if (!response.ok) {
            const error = value && typeof value === 'object' && 'error' in value ? value.error : null;
            throw new StaffOrderResponseError(typeof error === 'string' && error.length <= 500 ? `${error} ${UNKNOWN_OUTCOME}` : UNKNOWN_OUTCOME);
        }
        return { value, status: response.status };
    }

    private complete(draft: StaffOrderDraft, attempt: Attempt) {
        this.assertCurrent(attempt);
        try {
            const storage = this.options.storage();
            if (JSON.stringify(this.readDraft()) !== JSON.stringify(draft)) return;
            storage.removeItem(this.storageKey);
        } catch {
            // Acceptance is already verified. Returning its receipt clears the old cart even if
            // removal succeeded before storage threw; any retained record still blocks a new key.
        }
    }
}
