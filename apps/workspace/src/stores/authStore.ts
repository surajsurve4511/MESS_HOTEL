import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { UserMessRole, Profile, Organization, Mess, OrgType, SaasSubscription } from '@/types/database'
import { reconcileLocation, readLocationPreference, type LocationPreference } from '../platform/locations/locationSelection.ts'

interface AuthState {
    // Auth
    user: { id: string; email?: string; phone?: string } | null
    profile: Profile | null
    organization: Organization | null
    subscription: SaasSubscription | null
    orgType: OrgType
    roles: UserMessRole[]
    isAuthenticated: boolean
    isGuest: boolean
    isLoading: boolean

    // Active mess context
    activeMess: Mess | null
    messes: Mess[]
    locationPreference: LocationPreference | null

    // Actions
    setAuth: (data: {
        user: AuthState['user'];
        profile: Profile;
        organization: Organization;
        subscription?: SaasSubscription | null;
        roles: UserMessRole[];
        messes: Mess[];
    }) => void
    setProfile: (profile: Profile | null) => void
    setOrganization: (org: Organization | null) => void
    setRoles: (roles: UserMessRole[]) => void
    setMesses: (messes: Mess[]) => void
    setActiveMess: (mess: Mess | null) => void
    setIsLoading: (loading: boolean) => void
    logout: () => void
}

export const useAuthStore = create<AuthState>()(
    persist(
        (set) => ({
            user: null,
            profile: null,
            organization: null,
            subscription: null,
            orgType: 'mess',
            roles: [],
            isAuthenticated: false,
            isGuest: false,
            isLoading: true,
            activeMess: null,
            messes: [],
            locationPreference: null,

            setAuth: (data) => set(state => {
                const messes = data.messes.filter(mess => mess.org_id === data.organization.id)
                const activeMess = reconcileLocation(messes, data.organization.id, state.locationPreference)
                return {
                    user: data.user,
                    profile: data.profile,
                    organization: data.organization,
                    subscription: data.subscription ?? null,
                    orgType: data.organization?.type || 'mess',
                    roles: data.roles,
                    messes,
                    isAuthenticated: true,
                    isGuest: false,
                    activeMess,
                    locationPreference: activeMess ? { organizationId: activeMess.org_id, locationId: activeMess.id } : null,
                }
            }),
            setProfile: (profile) => set({ profile }),
            setOrganization: (org) => set(state => state.organization?.id === org?.id
                ? { organization: org, orgType: org?.type ?? 'mess' }
                : { organization: org, orgType: org?.type ?? 'mess', messes: [], activeMess: null, locationPreference: null }),
            setRoles: (roles) => set({ roles }),
            setMesses: (messes) => set(state => {
                const activeMess = reconcileLocation(messes, state.organization?.id ?? null, state.locationPreference)
                return { messes: messes.filter(mess => mess.org_id === state.organization?.id), activeMess, locationPreference: activeMess ? { organizationId: activeMess.org_id, locationId: activeMess.id } : null }
            }),
            setActiveMess: (mess) => set(state => {
                const activeMess = mess ? state.messes.find(item => item.id === mess.id && item.org_id === state.organization?.id && item.is_active) ?? null : null
                return { activeMess, locationPreference: activeMess ? { organizationId: activeMess.org_id, locationId: activeMess.id } : null }
            }),
            setIsLoading: (isLoading) => set({ isLoading }),
            logout: () => {
                // Clear JWT token from localStorage
                try { localStorage.removeItem('messmaster-token') } catch { /* Continue clearing in-memory authority if storage is unavailable. */ }
                set({
                    user: null,
                    profile: null,
                    organization: null,
                    subscription: null,
                    orgType: 'mess',
                    roles: [],
                    isAuthenticated: false,
                    isGuest: false,
                    activeMess: null,
                    messes: [],
                    locationPreference: null,
                })
            },
        }),
        {
            name: 'messmaster-auth',
            version: 1,
            migrate: (persisted) => ({ locationPreference: readLocationPreference(persisted) }),
            merge: (persisted, current) => ({ ...current, locationPreference: readLocationPreference(persisted) }),
            partialize: (state) => ({
                locationPreference: state.locationPreference,
            }),
        }
    )
)
