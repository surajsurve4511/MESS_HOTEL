import { resolveApiBase } from './apiBase';
import supabase from './supabase';
import type { ClientDirectory } from './clients';
import type {
    AdminTransition,
    AdminTransitionResult,
    AdminDirectoryQuery,
    AdminPlatformReporting,
    CourtesyGrantInput,
} from '@hospitalityos/contracts/admin-transitions';

/** Stable error categories let the UI distinguish expired security verification from outages. */
export class AdminApiError extends Error {
    readonly status: number;
    readonly code: string | null;
    constructor(message: string, status: number, code: string | null) {
        super(message); this.name = 'AdminApiError'; this.status = status; this.code = code;
    }
}

function getApiBase(): string {
    return resolveApiBase(import.meta.env.VITE_API_URL, import.meta.env.PROD,
        typeof window === 'undefined' ? 'localhost' : window.location.hostname);
}

async function getToken(): Promise<string | null> {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token ?? null;
}

function apiUnreachableMessage(): string {
    const base = getApiBase();
    return `Cannot reach the API server (${base}). Check the API deployment URL and connection.`;
}

async function request<T>(
    endpoint: string,
    options: RequestInit = {}
): Promise<T> {
    const token = await getToken();
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string> || {}),
    };

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    let response: Response;
    try {
        response = await fetch(`${getApiBase()}${endpoint}`, {
            ...options,
            headers,
        });
    } catch {
        throw new Error(apiUnreachableMessage());
    }

    if (!response.ok) {
        const error: unknown = await response.json().catch(() => null);
        const details = error && typeof error === 'object' ? error as Record<string, unknown> : {};
        throw new AdminApiError(typeof details.error === 'string' ? details.error : `HTTP ${response.status}`,
            response.status, typeof details.code === 'string' ? details.code : null);
    }

    return response.json();
}

export interface TelemetryResponse {
    time: string;
    database: { status: string; error?: string };
    metrics: unknown;
    billing: {
        mode: string;
        plansConfigured: number;
        webhookConfigured: boolean;
        providerHealth: {
            configured: boolean;
            mode: string;
            verifiedWorking: boolean;
            plansConfigured: number;
            webhookConfigured: boolean;
        };
    };
    backlog: {
        paymentWebhooks: { received?: number; failed?: number; dead_letter?: number; status?: string };
        oldestUnresolvedIssueAgeMinutes: number | null;
        failedDataTransfers: number;
    };
    backupEvidence: {
        status: string;
        lastRecordedAt: string | null;
    };
    incidentStatus: {
        status: string;
        active: boolean;
        message: string;
    };
}

export interface CourtesyGrantReceipt {
    grantId: string;
    organizationId: string;
    productId: string;
    planId: string;
    purpose: string;
    durationDays: number;
    startsAt: string;
    expiresAt: string;
    isCourtesy: boolean;
}

export const adminApi = {
    securityStatus: () => request<{ verifiedAt: string; expiresAt: string }>('/admin/security-status'),
    listOrganizations: (query: AdminDirectoryQuery) => request<ClientDirectory>(`/admin/organizations?${new URLSearchParams({ search: query.search, status: query.status, page: String(query.page), limit: String(query.limit) })}`),
    billingStatus: () => request<{ mode: string; plansConfigured: number; webhookConfigured: boolean }>('/admin/billing-status'),
    telemetry: () => request<TelemetryResponse>('/admin/telemetry'),
    reporting: () => request<AdminPlatformReporting>('/admin/reporting'),

    transition: (id: string, action: 'approve' | 'restore' | 'suspend' | 'reject', body: AdminTransition) =>
        request<AdminTransitionResult>(`/admin/organizations/${id}/${action}`, { method: 'POST', body: JSON.stringify(body) }),
    accessHistory: (id: string) => request<{ organizationId: string; events: AccessEvent[]; limit: number }>(`/admin/organizations/${id}/access-history`),

    grantCourtesy: (orgId: string, body: CourtesyGrantInput) =>
        request<CourtesyGrantReceipt>(`/admin/organizations/${orgId}/courtesy-grant`, { method: 'POST', body: JSON.stringify(body) }),
    revokeCourtesy: (grantId: string, reason: string) =>
        request<{ grantId: string; revokedAt: string; reason: string }>(`/admin/courtesy-grants/${grantId}/revoke`, { method: 'POST', body: JSON.stringify({ reason }) }),
};

export interface AccessEvent {
    id: string; actor_id: string; action: string; previous_status: string; next_status: string; reason: string; created_at: string;
}
