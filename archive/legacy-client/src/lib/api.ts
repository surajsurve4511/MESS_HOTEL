const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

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
        const error = await response.json().catch(() => ({ error: 'Request failed' }));
        throw new Error(error.error || `HTTP ${response.status}`);
    }

    return response.json();
}

// === Auth API ===
export const authApi = {
    login: (email: string, password: string) =>
        request<{
            token: string;
            user: { id: string; email: string; phone: string };
            profile: any;
            organization: any;
        }>('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password }),
        }),

    register: (data: { name: string; email: string; phone: string; password: string; org_name?: string }) =>
        request<{
            token: string;
            user: { id: string; email: string; phone: string };
            profile: any;
            organization: any;
        }>('/auth/register', {
            method: 'POST',
            body: JSON.stringify(data),
        }),

    me: () =>
        request<{
            user: any;
            profile: any;
            organization: any;
            roles: any[];
            messes: any[];
        }>('/auth/me'),
};

// === Dashboard API ===
export const dashboardApi = {
    getStats: () => request<{
        totalSubscribers: number;
        totalMesses: number;
        activeWorkers: number;
        pendingTasks: number;
    }>('/dashboard/stats'),

    getMesses: () => request<any[]>('/dashboard/messes'),

    getAlerts: () => request<{ type: string; message: string }[]>('/dashboard/alerts'),
};

// === Messes API ===
export const messesApi = {
    list: () => request<any[]>('/messes'),
    get: (id: string) => request<any>(`/messes/${id}`),
    create: (data: any) => request<any>('/messes', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: any) => request<any>(`/messes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
};

// === Upload API (uses FormData, not JSON) ===
export async function uploadImage(file: File): Promise<{ imageUrl: string }> {
    const token = getToken();
    const formData = new FormData();
    formData.append('image', file);

    const response = await fetch(`${API_BASE}/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
    });

    if (!response.ok) {
        const err = await response.json().catch(() => ({ error: 'Upload failed' }));
        throw new Error(err.error || 'Upload failed');
    }

    return response.json();
}

// === Dishes API ===
export const dishesApi = {
    list: () => request<any[]>('/dishes'),
    create: (data: any) => request<any>('/dishes', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: any) => request<any>(`/dishes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<{ message: string }>(`/dishes/${id}`, { method: 'DELETE' }),
};

// === Ingredients API ===
export const ingredientsApi = {
    list: () => request<any[]>('/ingredients'),
    create: (data: any) => request<any>('/ingredients', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: any) => request<any>(`/ingredients/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<{ message: string }>(`/ingredients/${id}`, { method: 'DELETE' }),
};

// === Inventory API ===
export const inventoryApi = {
    getStock: (messId: string) =>
        request<any[]>(`/inventory?messId=${messId}`),
    stockIn: (data: { messId: string; ingredientId: string; qty: number; notes?: string }) =>
        request<{ message: string }>('/inventory/stock-in', { method: 'POST', body: JSON.stringify(data) }),
    stockOut: (data: { messId: string; ingredientId: string; qty: number; type?: string; notes?: string }) =>
        request<{ message: string }>('/inventory/stock-out', { method: 'POST', body: JSON.stringify(data) }),
    shoppingList: (messId: string, weekStart: string) =>
        request<{ weekStatus: string | null; items: any[] }>(`/inventory/shopping-list?messId=${messId}&weekStart=${weekStart}`),
    transactions: (messId: string) =>
        request<any[]>(`/inventory/transactions?messId=${messId}`),
};

// === Suppliers API ===
export const suppliersApi = {
    list: () => request<any[]>('/suppliers'),
    create: (data: any) => request<any>('/suppliers', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: any) => request<any>(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<{ message: string }>(`/suppliers/${id}`, { method: 'DELETE' }),
};

// === Menu Planning API ===
export const menuApi = {
    getWeek: (messId: string, startDate: string) =>
        request<any>(`/menu?messId=${messId}&startDate=${startDate}`),
    saveSlot: (data: any) =>
        request<any>('/menu/slots', { method: 'POST', body: JSON.stringify(data) }),
    publish: (messId: string, weekStartDate: string) =>
        request<any>('/menu/publish', { method: 'POST', body: JSON.stringify({ messId, weekStartDate }) }),
    unpublish: (messId: string, weekStartDate: string) =>
        request<any>('/menu/unpublish', { method: 'POST', body: JSON.stringify({ messId, weekStartDate }) }),
    deleteWeek: (messId: string, weekStartDate: string) =>
        request<{ message: string }>(`/menu/week?messId=${messId}&weekStartDate=${weekStartDate}`, { method: 'DELETE' }),
};

// === Workers API ===
export const workersApi = {
    list: (messId?: string) =>
        request<any[]>(`/workers${messId ? `?messId=${messId}` : ''}`),
    create: (data: any) =>
        request<any>('/workers', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: any) =>
        request<any>(`/workers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    punchIn: (id: string) =>
        request<{ message: string; assignedTasks: number; punchInTime: string }>(
            `/workers/${id}/punch-in`, { method: 'POST' }
        ),
    punchOut: (id: string) =>
        request<{ message: string; tasksReassigned: number; punchOutTime: string }>(
            `/workers/${id}/punch-out`, { method: 'POST' }
        ),
    myTasks: () => request<any[]>('/workers/my-tasks'),
    attendanceToday: (messId: string) =>
        request<{ total: number; clockedIn: number; absent: number; workers: any[] }>(
            `/workers/attendance-today?messId=${messId}`
        ),
    credits: (messId: string, month?: string) =>
        request<{ month: string; bonusPerCredit: number; workers: any[] }>(
            `/workers/credits?messId=${messId}${month ? `&month=${month}` : ''}`
        ),
};

// === Tasks API ===
export const tasksApi = {
    board: (messId?: string) =>
        request<{ open: any[]; assigned: any[]; in_progress: any[]; done: any[] }>(
            `/tasks/board${messId ? `?messId=${messId}` : ''}`
        ),
    create: (data: any) =>
        request<any>('/tasks', { method: 'POST', body: JSON.stringify(data) }),
    updateStatus: (id: string, status: string) =>
        request<any>(`/tasks/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
    assign: (id: string, assignedTo: string) =>
        request<any>(`/tasks/${id}/assign`, { method: 'PUT', body: JSON.stringify({ assignedTo }) }),
    update: (id: string, data: any) =>
        request<any>(`/tasks/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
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
    list: (messId: string) => request<any[]>(`/subscribers?messId=${messId}`),
    create: (data: any) => request<any>('/subscribers', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: any) => request<any>(`/subscribers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => request<{ message: string }>(`/subscribers/${id}`, { method: 'DELETE' }),
    plans: {
        list: (messId: string) => request<any[]>(`/subscribers/plans?messId=${messId}`),
        create: (data: any) => request<any>('/subscribers/plans', { method: 'POST', body: JSON.stringify(data) }),
        update: (id: string, data: any) => request<any>(`/subscribers/plans/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
        delete: (id: string) => request<{ message: string }>(`/subscribers/plans/${id}`, { method: 'DELETE' }),
    },
};

// === Attendance API ===
export const attendanceApi = {
    grid: (messId: string, date: string) =>
        request<any>(`/attendance?messId=${messId}&date=${date}`),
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
        request<any[]>(`/billing/invoices?messId=${messId}${month ? `&month=${month}` : ''}`),
    pay: (data: { invoiceId: string; amount: number; method: string; reference?: string }) =>
        request<any>('/billing/pay', { method: 'POST', body: JSON.stringify(data) }),
    recordPayment: (invoiceId: string, data: any) =>
        request<any>(`/billing/invoices/${invoiceId}/payments`, { method: 'POST', body: JSON.stringify(data) }),
};

// === Analytics API ===
export const analyticsApi = {
    dashboard: (messId: string) => request<any>(`/analytics/dashboard?messId=${messId}`),
};

export const posApi = {
    list: (messId: string) => request<any[]>(`/pos?messId=${messId}`),
    create: (data: any) => request<any>('/pos', { method: 'POST', body: JSON.stringify(data) })
};

export const kdsApi = {
    list: (messId: string) => request<any[]>(`/kds?messId=${messId}`),
    updateStatus: (id: string, status: 'preparing' | 'ready' | 'completed') => 
        request<any>(`/kds/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) })
};

export const publicApi = {
    getMenu: (messId: string) => request<any>(`/public/menu/${messId}`),
    placeOrder: (data: any) => request<any>('/public/order', { method: 'POST', body: JSON.stringify(data) })
};

export const tabsApi = {
    list: (messId: string) => request<any[]>(`/tabs?messId=${messId}`),
    settle: (data: any) => request<any>('/tabs/settle', { method: 'PUT', body: JSON.stringify(data) })
};

export const globalApi = {
    stats: () => request<any>('/global/stats')
};

// === Health Check ===
export const healthCheck = () =>
    request<{ status: string; time: string; database: string }>('/health');

// === Transport API ===
export const transportApi = {
    list: () => request<any[]>('/transport/dispatches'),
    create: (data: any) => request<any>('/transport/dispatches', { method: 'POST', body: JSON.stringify(data) }),
    updateStatus: (id: string, status: string) => request<any>(`/transport/dispatches/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
};
