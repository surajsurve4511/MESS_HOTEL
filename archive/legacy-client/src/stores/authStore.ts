import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Profile, Organization, Mess, UserMessRole } from '@/types/database'

interface AuthState {
    // Auth
    user: { id: string; email?: string; phone?: string } | null
    profile: Profile | null
    organization: Organization | null
    roles: UserMessRole[]
    isAuthenticated: boolean
    isLoading: boolean
    token: string | null

    // Active mess context
    activeMess: Mess | null
    messes: Mess[]

    // Actions
    setUser: (user: AuthState['user']) => void
    setProfile: (profile: Profile | null) => void
    setOrganization: (org: Organization | null) => void
    setRoles: (roles: UserMessRole[]) => void
    setMesses: (messes: Mess[]) => void
    setActiveMess: (mess: Mess | null) => void
    setIsLoading: (loading: boolean) => void
    setToken: (token: string | null) => void
    logout: () => void
}

export const useAuthStore = create<AuthState>()(
    persist(
        (set) => ({
            user: null,
            profile: null,
            organization: null,
            roles: [],
            isAuthenticated: false,
            isLoading: true,
            token: null,
            activeMess: null,
            messes: [],

            setUser: (user) => set({ user, isAuthenticated: !!user }),
            setProfile: (profile) => set({ profile }),
            setOrganization: (org) => set({ organization: org }),
            setRoles: (roles) => set({ roles }),
            setMesses: (messes) => set({ messes }),
            setActiveMess: (mess) => set({ activeMess: mess }),
            setIsLoading: (isLoading) => set({ isLoading }),
            setToken: (token) => {
                if (token) {
                    localStorage.setItem('messmaster-token', token)
                } else {
                    localStorage.removeItem('messmaster-token')
                }
                set({ token })
            },
            logout: () => {
                localStorage.removeItem('messmaster-token')
                set({
                    user: null,
                    profile: null,
                    organization: null,
                    roles: [],
                    isAuthenticated: false,
                    token: null,
                    activeMess: null,
                    messes: [],
                })
            },
        }),
        {
            name: 'messmaster-auth',
            partialize: (state) => ({
                activeMess: state.activeMess,
                token: state.token,
            }),
        }
    )
)
