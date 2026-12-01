import type { KitchenTicket, RoomTab, TabSettlement, OrderReceipt, PublicMenu, RestaurantDashboard, OrderAuditEntry, LocationAuditEntry, AnalyticsReport } from '../types/operations';
import type { MealPlan, MemberRecord, InvoiceRecord, AttendanceGrid, MenuWeekRecord } from '../types/operations';
import type { DishRecord, DishVariant, ModifierGroup, StockItem, ShoppingItem, StockTransaction, Supplier, WorkerRecord, WorkerCredit, TaskRecord, RestaurantTable, RestaurantFloor, RestaurantExpense, RestaurantCustomer, GlobalStats, Dispatch } from '../types/operations';
import { downloadRestaurantReceipt } from '../products/restaurant/downloadReceipt'
import { API_BASE } from './apiBase';
import supabase from './supabase';
/** Authenticated API requests and legacy endpoint adapters. Codex, 2026-10-08. */
import type { Profile, Organization, Mess, UserMessRole, SaasSubscription, Ingredient } from '../types/database';
import type { BusinessSetupInput, BusinessSetupResult } from '@hospitalityos/contracts/business-setup';


/** A stable server failure code lets account flows choose the right recovery action. */
export class ApiError extends Error {
    readonly status: number;
    readonly code?: string;
    constructor(message: string, status: number, code?: string) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.code = code;
    }
}

function getToken(): string | null {
    const stored = localStorage.getItem('messmaster-token');
    return stored;
}

export function setToken(token: string) {
    localStorage.setItem('messmaster-token', token);
}

export function clearToken() {
    localStorage.removeItem('messmaster-token');
}

async function request<T>(
    endpoint: string,
    options: RequestInit = {}
): Promise<T> {
    const token = getToken();
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string> || {}),
    };

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
    });

    if (!response.ok) {
        const error: unknown = await response.json().catch(() => null);
        const body = error && typeof error === 'object' ? error as Record<string, unknown> : {};
        throw new ApiError(typeof body.error === 'string' ? body.error : `HTTP ${response.status}`,
            response.status, typeof body.code === 'string' ? body.code : undefined);
    }
    const contentType = response.headers?.get?.('content-type') || '';
    if (contentType && !contentType.includes('application/json')) {
        throw new ApiError(`Expected JSON response but received ${contentType}`, response.status);
    }
    const result = await response.json().catch(() => {
        throw new ApiError('Failed to parse server response as JSON', response.status);
    });
    
    // Auto-unwrap the common { data: [...], error: null } response format
    // to prevent white screen crashes when the frontend expects an array
    if (result && typeof result === 'object' && 'data' in result && result.error === null) {
        return result.data;
    }
    
    return result;
}

// Existing admin screen uses these endpoints; authorization remains enforced by the server.
interface AdminOrganization {
    id: string;
    name: string;
    type: string;
    approval_status: string;
    created_at: string;
    owner?: { email?: string } | null;
}

export const superAdminApi = {
    organizations: () => request<AdminOrganization[]>('/admin/organizations'),
    approve: (id: string) => request<{ success: boolean; message: string }>(
        `/admin/organizations/${encodeURIComponent(id)}/approve`, { method: 'POST', body: '{}' }
    ),
};

/**
 * Direct Supabase profile & business context loader (official Supabase SDK pattern).
 * Runs directly in the browser via client SDK without dependency on Express serverless functions.
 */
export async function fetchProfileContextFromSupabase(): Promise<{
    user: { id: string; email: string; phone: string };
    profile: Profile;
    organization: Organization;
    roles: UserMessRole[];
    messes: Mess[];
    subscription?: SaasSubscription | null;
}> {
    // 1. Official Supabase RPC pattern: single round-trip database function
    try {
        const { data: rpcData, error: rpcError } = await supabase.rpc('get_my_profile_context');
        if (!rpcError && rpcData && typeof rpcData === 'object' && 'user' in rpcData) {
            return rpcData as Awaited<ReturnType<typeof fetchProfileContextFromSupabase>>;
        }
    } catch {
        // Fall through to direct table reads
    }

    // 2. Official Supabase direct table query pattern using authenticated user session
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData?.user) {
        throw new ApiError('Not authenticated with Supabase', 401);
    }
    const authUser = authData.user;

    const { data: profile, error: profileErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

    if (profileErr || !profile) {
        throw new ApiError('Complete your business setup to open the workspace.', 409, 'BUSINESS_SETUP_REQUIRED');
    }

    const [orgRes, rolesRes, messesRes, subRes] = await Promise.all([
        supabase.from('organizations').select('*').eq('id', profile.org_id).single(),
        supabase.from('user_mess_roles').select('*, roles(name, permissions)').eq('user_id', profile.id),
        supabase.from('messes').select('*').eq('org_id', profile.org_id).order('name'),
        supabase.from('saas_subscriptions').select('*').eq('org_id', profile.org_id).maybeSingle(),
    ]);

    if (orgRes.error || !orgRes.data) {
        throw new ApiError('Business context could not be verified. Please retry.', 503, 'WORKSPACE_UNAVAILABLE');
    }

    const org = orgRes.data;
    const isOwner = org.owner_id === profile.id;
    const rawRoles = (rolesRes.data ?? []) as UserMessRole[];
    const mappedRoles = rawRoles.map(r => ({
        ...r,
        role_name: r.roles?.name,
        permissions: r.roles?.permissions,
    }));
    const assignedMessIds = new Set(rawRoles.map(r => r.mess_id));
    const allMesses = (messesRes.data ?? []) as Mess[];
    const filteredMesses = allMesses.filter(m => m.org_id === org.id && (isOwner || assignedMessIds.has(m.id)));

    return {
        user: { id: profile.id, email: authUser.email ?? profile.email, phone: profile.phone },
        profile: {
            ...profile,
            is_super_admin: profile.is_super_admin === true,
        },
        organization: org,
        subscription: (subRes.data as SaasSubscription | null) ?? null,
        roles: mappedRoles,
        messes: filteredMesses,
    };
}

// === Auth API ===
export const authApi = {
    completeBusinessSetup: (details: BusinessSetupInput) => request<BusinessSetupResult>('/v1/identity/business-setup', {
        method: 'POST', body: JSON.stringify(details),
    }),
    businessSetup: () => request<{ organizationId: string; settings: BusinessSetupResult['settings'] | null }>('/v1/identity/business-setup'),

    me: async () => {
        try {
            return await request<{
                user: { id: string; email: string; phone: string };
                profile: Profile;
                organization: Organization;
                roles: UserMessRole[];
                messes: Mess[];
                subscription?: SaasSubscription | null;
            }>('/auth/me');
        } catch (err: unknown) {
            // When /api/auth/me returns 404/405/502/503/504 or network failure, use official Supabase pattern
            if (err instanceof ApiError && [404, 405, 502, 503, 504].includes(err.status)) {
                return await fetchProfileContextFromSupabase();
            }
            if (err instanceof TypeError || (err instanceof Error && (err.message.includes('fetch') || err.message.includes('404')))) {
                return await fetchProfileContextFromSupabase();
            }
            throw err;
        }
    },

    checkBusinessTag: (tag: string) =>
        request<{ available: boolean; tag?: string; message?: string; error?: string }>(
            `/auth/check-business-tag?tag=${encodeURIComponent(tag)}`
        ),

    forgotPassword: (email: string) =>
        request<{ message: string }>('/auth/forgot-password', {
            method: 'POST',
            body: JSON.stringify({ email }),
        }),

    updateProfile: async (data: { name: string; phone: string }) => {
        try {
            return await request<{ profile: Profile }>('/auth/profile', {
                method: 'PUT',
                body: JSON.stringify(data),
            });
        } catch (err: unknown) {
            if (err instanceof ApiError && [404, 405, 502, 503, 504].includes(err.status)) {
                const { data: user } = await supabase.auth.getUser();
                if (user?.user) {
                    const { data: updated, error } = await supabase
                        .from('profiles')
                        .update({ name: data.name, phone: data.phone })
                        .eq('id', user.user.id)
                        .select()
                        .single();
                    if (!error && updated) {
                        return { profile: updated as Profile };
                    }
                }
            }
            throw err;
        }
    },

    changePassword: (data: { currentPassword?: string; newPassword?: string }) =>
        request<{ message: string }>('/auth/change-password', {
            method: 'PUT',
            body: JSON.stringify(data),
        }),

    deleteAccount: () =>
        request<{ message: string }>('/auth/account', {
            method: 'DELETE',
        }),
};

// === Dashboard API ===
export const dashboardApi = {
    getStats: async () => {
        try {
            return await request<{
                totalSubscribers: number;
                totalMesses: number;
                activeWorkers: number;
                pendingTasks: number;
            }>('/dashboard/stats');
        } catch (err: unknown) {
            if (err instanceof ApiError && [404, 405, 502, 503, 504].includes(err.status)) {
                const { data: messes } = await supabase.from('messes').select('id').eq('is_active', true);
                return {
                    totalSubscribers: 0,
                    totalMesses: messes?.length ?? 0,
                    activeWorkers: 0,
                    pendingTasks: 0,
                };
            }
            throw err;
        }
    },

    getMesses: async () => {
        try {
            return await request<Mess[]>('/dashboard/messes');
        } catch (err: unknown) {
            if (err instanceof ApiError && [404, 405, 502, 503, 504].includes(err.status)) {
                const { data } = await supabase.from('messes').select('*').order('name');
                return data ?? [];
            }
            throw err;
        }
    },

    getAlerts: async () => {
        try {
            return await request<{ type: string; message: string }[]>('/dashboard/alerts');
        } catch (err: unknown) {
            if (err instanceof ApiError && [404, 405, 502, 503, 504].includes(err.status)) {
                return [];
            }
            throw err;
        }
    },
};

// === Messes API ===
export const messesApi = {
    beginClosing: (id: string, body: { key: string; reason: string }) => request<unknown>(`/v1/locations/${encodeURIComponent(id)}/closing`, { method: 'POST', body: JSON.stringify(body) }),
    list: async (context?: { signal?: AbortSignal }) => {
        try {
            return await request<Mess[]>('/messes', { signal: context?.signal });
        } catch (err: unknown) {
            if (err instanceof ApiError && [404, 405, 502, 503, 504].includes(err.status)) {
                const { data } = await supabase.from('messes').select('*').order('name');
                return (data ?? []) as Mess[];
            }
            throw err;
        }
    },
    get: (id: string) => request<Mess>(`/messes/${id}`),
    create: (data: unknown) => request<Mess>('/messes', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: unknown) => request<Mess>(`/messes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<{ message: string }>(`/messes/${id}`, { method: 'DELETE' }),
    closureChecklist: (id: string, signal?: AbortSignal) => request<unknown>(`/v1/locations/${encodeURIComponent(id)}/closure-checklist`, { signal }),
};

// Image transport validates the raw body and response before returning a persisted URL.
export { uploadImage } from './imageUpload';

// === Dishes API ===
export const dishesApi = {
    list: () => request<DishRecord[]>('/dishes'),
    create: (data: unknown) => request<DishRecord>('/dishes', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: unknown) => request<DishRecord>(`/dishes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<{ message: string }>(`/dishes/${id}`, { method: 'DELETE' }),
    // Variants
    getVariants: (id: string) => request<DishVariant[]>(`/dishes/${id}/variants`),
    createVariant: (id: string, data: unknown) => request<DishVariant>(`/dishes/${id}/variants`, { method: 'POST', body: JSON.stringify(data) }),
    updateVariant: (id: string, variantId: string, data: unknown) =>
        request<DishVariant>(`/dishes/${id}/variants/${variantId}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteVariant: (id: string, variantId: string) =>
        request<DishVariant>(`/dishes/${id}/variants/${variantId}`, { method: 'DELETE' }),
    // Modifiers
    getModifiers: (id: string) => request<ModifierGroup[]>(`/dishes/${id}/modifiers`),
    createModifierGroup: (id: string, data: unknown) =>
        request<ModifierGroup>(`/dishes/${id}/modifiers`, { method: 'POST', body: JSON.stringify(data) }),
    linkModifierGroup: (id: string, groupId: string) =>
        request<DishRecord>(`/dishes/${id}/modifiers/link`, { method: 'POST', body: JSON.stringify({ group_id: groupId }) }),
    unlinkModifierGroup: (id: string, groupId: string) =>
        request<DishRecord>(`/dishes/${id}/modifiers/${groupId}`, { method: 'DELETE' }),
    allModifierGroups: () => request<ModifierGroup[]>('/dishes/all-modifier-groups'),
};

// === Ingredients API ===
export const ingredientsApi = {
    list: () => request<Ingredient[]>('/ingredients'),
    create: (data: unknown) => request<Ingredient>('/ingredients', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: unknown) => request<Ingredient>(`/ingredients/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<{ message: string }>(`/ingredients/${id}`, { method: 'DELETE' }),
};

// === Inventory API ===
export const inventoryApi = {
    getStock: (messId: string) =>
        request<StockItem[]>(`/inventory?messId=${messId}`),
    stockIn: (data: { messId: string; ingredientId: string; qty: number; notes?: string }) =>
        request<{ message: string }>('/inventory/stock-in', { method: 'POST', body: JSON.stringify(data) }),
    stockOut: (data: { messId: string; ingredientId: string; qty: number; type?: string; notes?: string }) =>
        request<{ message: string }>('/inventory/stock-out', { method: 'POST', body: JSON.stringify(data) }),
    shoppingList: (messId: string, weekStart: string) =>
        request<{ weekStatus: string | null; items: ShoppingItem[] }>(`/inventory/shopping-list?messId=${messId}&weekStart=${weekStart}`),
    transactions: (messId: string) =>
        request<StockTransaction[]>(`/inventory/transactions?messId=${messId}`),
};

// === Suppliers API ===
export const suppliersApi = {
    list: () => request<Supplier[]>('/suppliers'),
    create: (data: unknown) => request<Supplier>('/suppliers', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: unknown) => request<Supplier>(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<{ message: string }>(`/suppliers/${id}`, { method: 'DELETE' }),
};

// === Menu Planning API ===
export const menuApi = {
    getWeek: (messId: string, startDate: string) =>
        request<MenuWeekRecord>(`/menu?messId=${messId}&startDate=${startDate}`),
    saveSlot: (data: unknown) =>
        request<unknown>('/menu/slots', { method: 'POST', body: JSON.stringify(data) }),
    publish: (messId: string, weekStartDate: string) =>
        request<unknown>('/menu/publish', { method: 'POST', body: JSON.stringify({ messId, weekStartDate }) }),
    unpublish: (messId: string, weekStartDate: string) =>
        request<unknown>('/menu/unpublish', { method: 'POST', body: JSON.stringify({ messId, weekStartDate }) }),
    deleteWeek: (messId: string, weekStartDate: string) =>
        request<{ message: string }>(`/menu/week?messId=${messId}&weekStartDate=${weekStartDate}`, { method: 'DELETE' }),
};

// === Workers API ===
export const workersApi = {
    list: (messId?: string) =>
        request<WorkerRecord[]>(`/workers${messId ? `?messId=${messId}` : ''}`),
    create: (data: unknown) =>
        request<unknown>('/workers', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: unknown) =>
        request<unknown>(`/workers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    punchIn: (id: string) =>
        request<{ message: string; assignedTasks: number; punchInTime: string }>(
            `/workers/${id}/punch-in`, { method: 'POST' }
        ),
    punchOut: (id: string) =>
        request<{ message: string; tasksReassigned: number; punchOutTime: string }>(
            `/workers/${id}/punch-out`, { method: 'POST' }
        ),
    myTasks: () => request<TaskRecord[]>('/workers/my-tasks'),
    attendanceToday: (messId: string) =>
        request<{ total: number; clockedIn: number; absent: number; workers: WorkerRecord[] }>(
            `/workers/attendance-today?messId=${messId}`
        ),
    credits: (messId: string, month?: string) =>
        request<{ month: string; bonusPerCredit: number; workers: WorkerCredit[] }>(
            `/workers/credits?messId=${messId}${month ? `&month=${month}` : ''}`
        ),
};

// === Tasks API ===
export const tasksApi = {
    board: (messId?: string) =>
        request<{ open: TaskRecord[]; assigned: TaskRecord[]; in_progress: TaskRecord[]; done: TaskRecord[] }>(
            `/tasks/board${messId ? `?messId=${messId}` : ''}`
        ),
    create: (data: unknown) =>
        request<TaskRecord>('/tasks', { method: 'POST', body: JSON.stringify(data) }),
    updateStatus: (id: string, status: string) =>
        request<TaskRecord>(`/tasks/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
    assign: (id: string, assignedTo: string) =>
        request<TaskRecord>(`/tasks/${id}/assign`, { method: 'PUT', body: JSON.stringify({ assignedTo }) }),
    update: (id: string, data: unknown) =>
        request<TaskRecord>(`/tasks/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) =>
        request<{ message: string; id: string }>(`/tasks/${id}`, { method: 'DELETE' }),
    generateFromMenu: (messId: string, menuWeekId: string) =>
        request<{ generated: number; message: string }>('/tasks/generate-from-menu', {
            method: 'POST',
            body: JSON.stringify({ messId, menuWeekId }),
        }),
};

// === Subscribers API ===
export const subscribersApi = {
    list: (messId: string) => request<MemberRecord[]>(`/subscribers?messId=${messId}`),
    create: (data: unknown) => request<unknown>('/subscribers', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: unknown) => request<unknown>(`/subscribers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<{ message: string }>(`/subscribers/${id}`, { method: 'DELETE' }),
    plans: {
        list: (messId: string) => request<MealPlan[]>(`/subscribers/plans?messId=${messId}`),
        create: (data: unknown) => request<unknown>('/subscribers/plans', { method: 'POST', body: JSON.stringify(data) }),
        update: (id: string, data: unknown) => request<unknown>(`/subscribers/plans/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
        delete: (id: string) => request<{ message: string }>(`/subscribers/plans/${id}`, { method: 'DELETE' }),
    },
};

// === Attendance API ===
export const attendanceApi = {
    grid: (messId: string, date: string) =>
        request<AttendanceGrid>(`/attendance?messId=${messId}&date=${date}`),
    mark: (data: { messId: string; subscriberId: string; mealType: string; date: string; status: string }) =>
        request<{ message: string }>('/attendance/mark', { method: 'POST', body: JSON.stringify(data) }),
    bulkMark: (data: { messId: string; mealType: string; date: string; status: string }) =>
        request<{ message: string }>('/attendance/bulk-mark', { method: 'POST', body: JSON.stringify(data) }),
};

// === Billing API ===
export const billingApi = {
    generate: (messId: string, month: string) =>
        request<{ message: string }>('/billing/generate', { method: 'POST', body: JSON.stringify({ messId, month }) }),
    invoices: (messId: string, month?: string) =>
        request<InvoiceRecord[]>(`/billing/invoices?messId=${messId}${month ? `&month=${month}` : ''}`),
};

// === Analytics API ===
export const analyticsApi = {
    dashboard: (messId: string, timeline?: string, signal?: AbortSignal) =>
        request<AnalyticsReport>(`/analytics/dashboard${toQueryString({ messId, timeline })}`, { signal }),
};

export const posApi = {
    list: (messId: string) => request<KitchenTicket[]>(`/pos?messId=${messId}`),
    create: (data: unknown) => request<OrderReceipt>('/pos', { method: 'POST', body: JSON.stringify(data) })
};

export const kdsApi = {
    list: (messId: string) => request<KitchenTicket[]>(`/kds?messId=${messId}`),
    updateStatus: (id: string, status: 'preparing' | 'ready' | 'completed') => 
        request<unknown>(`/kds/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) })
};

export const publicApi = {
    getMenu: (messId: string) => request<PublicMenu>(`/public/menu/${messId}`),
    placeOrder: (data: unknown) => request<OrderReceipt>('/public/order', { method: 'POST', body: JSON.stringify(data) }),
};

export const tabsApi = {
    list: (messId: string) => request<RoomTab[]>(`/tabs?messId=${messId}`),
    settle: (data: unknown) => request<TabSettlement>('/tabs/settle', { method: 'PUT', body: JSON.stringify(data) })
};

export const globalApi = {
    stats: () => request<GlobalStats>('/global/stats')
};

// === Health Check ===
export const healthCheck = () =>
    request<{ status: string; time: string; database: string }>('/health');

// === Transport API ===
export const transportApi = {
    list: () => request<Dispatch[]>('/transport/dispatches'),
    create: (data: unknown) => request<Dispatch>('/transport/dispatches', { method: 'POST', body: JSON.stringify(data) }),
    updateStatus: (id: string, status: string) => request<Dispatch>(`/transport/dispatches/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
};

// === SaaS Billing API ===
export const saasBillingApi = {
    createCheckoutSession: async (data: { orgId: string, email: string, plan?: string }) => {
        const token = getToken();
        const response = await fetch(`${API_BASE}/saas-billing/checkout`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
            },
            body: JSON.stringify(data)
        });
        if (!response.ok) throw new Error('Failed to create checkout session');
        return response.json();
    },
    verifyPayment: async (data: { orgId: string, plan?: string, paymentId: string, orderId: string, signature: string }) => {
        const token = getToken();
        const response = await fetch(`${API_BASE}/saas-billing/verify`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
            },
            body: JSON.stringify(data)
        });
        if (!response.ok) throw new Error('Failed to verify payment');
        return response.json();
    }
};

export async function checkApiReachable(): Promise<boolean> {
    try {
        const response = await fetch(`${API_BASE}/health`);
        return response.ok;
    } catch {
        return false;
    }
}

function toQueryString(params?: Record<string, unknown>): string {
    if (!params) return '';
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
            search.set(key, String(value));
        }
    });
    const query = search.toString();
    return query ? `?${query}` : '';
}

export const restaurantApi = {
    getCapabilities: (messId: string, signal?: AbortSignal) => request<unknown>(`/restaurant/capabilities?messId=${encodeURIComponent(messId)}`, { signal, cache: 'no-store' }),
    dashboard: (messId?: string, date?: string) => request<RestaurantDashboard>(`/restaurant/dashboard?messId=${messId}${date ? `&date=${date}` : ''}`),
    getExpenses: (params?: Record<string, unknown>) => request<RestaurantExpense[]>(`/restaurant/expenses${toQueryString(params)}`),
    createExpense: (data: unknown) => request<RestaurantExpense>('/restaurant/expenses', { method: 'POST', body: JSON.stringify(data) }),
    getOrders: (params?: Record<string, unknown>, signal?: AbortSignal) => request<unknown>(`/restaurant/orders${toQueryString(params)}`, { signal, cache: 'no-store' }),
    createOrder: (data: unknown) => request<unknown>('/restaurant/orders', { method: 'POST', body: JSON.stringify(data) }),
    confirmOrder: (id: string) => request<unknown>(`/restaurant/orders/${id}/confirm`, { method: 'PUT' }),
    rejectOrder: (id: string, reason: string) => request<unknown>(`/restaurant/orders/${id}/reject`, { method: 'PUT', body: JSON.stringify({ reason }) }),
    updateOrderStatus: (id: string, status: string, reason?: string) => request<unknown>(`/restaurant/orders/${id}/status`, { method: 'PUT', body: JSON.stringify({ status, reason }) }),
    downloadBill: downloadRestaurantReceipt,
    recordPayment: (id: string, data: unknown) => request<unknown>(`/restaurant/orders/${id}/payment`, { method: 'PUT', body: JSON.stringify(data) }),
    getTables: (messId: string) => request<{ tables: RestaurantTable[]; floors: RestaurantFloor[] }>(`/restaurant/tables?messId=${messId}`),
    createFloor: (data: unknown) => request<unknown>('/restaurant/tables/floors', { method: 'POST', body: JSON.stringify(data) }),
    updateTable: (id: string, data: unknown) => request<unknown>(`/restaurant/tables/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    createTable: (data: unknown) => request<unknown>('/restaurant/tables', { method: 'POST', body: JSON.stringify(data) }),
    deleteTable: (id: string) => request<unknown>(`/restaurant/tables/${id}`, { method: 'DELETE' }),
    getKOTs: (messId: string, signal?: AbortSignal) => request<unknown>(`/restaurant/kot?messId=${encodeURIComponent(messId)}`, { signal, cache: 'no-store' }),
    updateKOTStatus: (id: string, status: string) => request<unknown>(`/restaurant/kot/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
    getCustomers: () => request<RestaurantCustomer[]>('/restaurant/customers'),
    createCustomer: (data: unknown) => request<unknown>('/restaurant/customers', { method: 'POST', body: JSON.stringify(data) }),
    getOrderAuditLog: (id: string) => request<OrderAuditEntry[]>(`/restaurant/orders/${id}/audit-log`),
    getAuditLog: (params?: Record<string, unknown>) => request<LocationAuditEntry[]>(`/restaurant/audit-log${toQueryString(params)}`),
};

/** Shared authenticated transport for typed product adapters. */
export {request as apiRequest};
