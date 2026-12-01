// MessMaster Pro — TypeScript type definitions
// Entity interfaces for the frontend

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type MealType = 'breakfast' | 'lunch' | 'snacks' | 'dinner'
export type MenuStatus = 'draft' | 'published'
export type AttendanceStatus = 'present' | 'absent' | 'credit'
export type TaskStatus = 'open' | 'assigned' | 'in_progress' | 'done' | 'overdue'
export type TaskPriority = 'low' | 'normal' | 'high' | 'critical'
export type WorkerAttendanceStatus = 'present' | 'absent' | 'late' | 'half_day'
export type InventoryTxnType = 'in' | 'out' | 'waste' | 'adjustment'
export type DispatchStatus = 'pending' | 'approved' | 'dispatched' | 'delivered' | 'cancelled'
export type InvoiceStatus = 'generated' | 'sent' | 'paid' | 'overdue'
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank_transfer'
export type SubscriberStatus = 'active' | 'paused' | 'cancelled' | 'expired'

export interface Organization {
    id: string
    owner_id: string
    name: string
    created_at: string
}

export interface Mess {
    id: string
    org_id: string
    name: string
    address: string
    coords: Json | null
    capacity: number
    timezone: string
    is_active: boolean
    created_at: string
}

export interface Profile {
    id: string
    org_id: string | null
    name: string
    phone: string | null
    email: string | null
    avatar_url: string | null
    language_pref: string
    role?: string
    created_at: string
}

export interface Role {
    id: string
    org_id: string
    name: string
    permissions: Json
    is_system: boolean
}

export interface UserMessRole {
    id: string
    user_id: string
    mess_id: string | null
    role_id: string
    role?: Role
    granted_by: string
    granted_at: string
}

export interface Dish {
    id: string
    org_id: string
    name: string
    category: string
    is_veg: boolean
    prep_time_mins: number
    est_cost_per_portion: number
    notes: string | null
    image_url: string | null
}

export interface DishIngredient {
    id: string
    dish_id: string
    ingredient_id: string
    qty_per_portion: number
    unit: string
}

export interface MenuWeek {
    id: string
    mess_id: string
    week_start_date: string
    status: MenuStatus
    published_at: string | null
    created_by: string
}

export interface MenuSlot {
    id: string
    menu_week_id: string
    day_of_week: number // 1-7 (Mon-Sun)
    meal_type: MealType
    dishes: Json
    portions: number
    notes: string | null
}

export interface Ingredient {
    id: string
    org_id: string
    name: string
    unit: string
    category: string
    is_central: boolean
}

export interface Subscriber {
    id: string
    mess_id: string
    profile_id: string
    plan_id: string | null
    start_date: string
    end_date: string | null
    balance_credits: number
    status: SubscriberStatus
    qr_code: string | null
    profile?: Profile
}

export interface SubscriptionPlan {
    id: string
    mess_id: string
    name: string
    meals_included: Json
    price_monthly: number
    price_per_meal: number
    absence_credit: boolean
}

export interface SubscriberAttendance {
    id: string
    mess_id: string
    subscriber_id: string
    date: string
    meal_type: MealType
    status: AttendanceStatus
    cutoff_passed: boolean
    marked_by: string | null
    marked_at: string | null
    scan_verified: boolean
}

export interface Worker {
    id: string
    mess_id: string
    profile_id: string
    role_id: string
    shift_start: string
    shift_end: string
    salary_monthly: number
    joining_date: string
    status: string
    profile?: Profile
}

export interface Task {
    id: string
    mess_id: string
    type: string
    title: string
    description: string | null
    assigned_to: string | null
    priority: TaskPriority
    status: TaskStatus
    due_at: string | null
    completed_at: string | null
    created_by: string
}

// Meal timing configuration
export const MEAL_TIMINGS: Record<MealType, { start: string; end: string; label: string }> = {
    breakfast: { start: '07:30', end: '09:00', label: 'Breakfast' },
    lunch: { start: '12:00', end: '14:00', label: 'Lunch' },
    snacks: { start: '16:30', end: '18:00', label: 'Snacks' },
    dinner: { start: '19:30', end: '21:00', label: 'Dinner' },
}
