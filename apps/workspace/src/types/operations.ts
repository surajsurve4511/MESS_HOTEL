import type { CreditInvoice } from '@/products/mess/InvoiceLedger'
import type { MealType } from './database'
/** Response shapes for the existing operational HTTP adapters. Runtime authority stays on the server. */
import type { Dish, Ingredient, Mess, Task, Worker } from './database'
import type { DishForCustomize } from '@/components/restaurant/DishCustomizationModal'

export interface RecipeItem { id?: string; ingredient_id: string; name?: string; qty_per_portion: number | string; unit: string }
export type DishRecord = Dish & Partial<Pick<DishForCustomize, 'variants' | 'modifierGroups'>> & { price?: number; recipe?: RecipeItem[] }
export type DishVariant = NonNullable<DishForCustomize['variants']>[number]
export type ModifierGroup = NonNullable<DishForCustomize['modifierGroups']>[number]
export interface StockItem extends Ingredient { current_stock: number; reorder_threshold: number; stock_last_updated: string | null; inventory_record_id: string | null; status: 'ok' | 'low' | 'out' }
export interface ShoppingItem { ingredient_id: string; name: string; unit: string; category: string; total_needed: number; in_stock: number; to_buy: number }
export interface StockTransaction { id: string; ingredient_id: string; ingredient_name: string; ingredient_unit: string; done_by_name: string | null; qty: number; type: string; notes: string | null; created_at: string }
export interface Supplier { type: string; items_supplied: string; payment_terms: string; id: string; name: string; phone: string | null; email: string | null; address: string | null; category: string | null; notes: string | null; contact_person: string | null; gst_number: string | null }
export interface WorkerRecord extends Worker { worker_name: string; worker_phone: string | null; role_name: string | null; today_check_in: string | null; today_check_out: string | null }
export interface WorkerCredit { worker_id: string; worker_name: string; role_name: string; salary_monthly: number; total_credits: number; tasks_completed: number; credit_bonus: number; estimated_payout: number }
export interface TaskRecord extends Task { assigned_to_name?: string | null; credit_value?: number; created_at: string }
export interface RestaurantTable { id: string; table_number: string; capacity: number; shape: string; floor_id: string | null; status: string; current_order?: { id: string; order_number: string; total_amount: number; created_at: string } | null }
export interface RestaurantFloor { id: string; name: string; sort_order: number }
export interface RestaurantExpense { id: string; date: string; category: string; description: string | null; amount: number; payment_method: string; vendor_name: string | null; created_at: string }
export interface RestaurantCustomer { id: string; name: string; phone: string | null; email: string | null; tags: string[]; last_visit_at: string | null; total_visits: number; total_spent: number; loyalty_points: number }
export interface GlobalStats { totalSubRevenue: number; totalPOSRevenue: number; totalActiveSubs: number; globalAttendanceToday: number; branchData: { id: string; name: string; isActive: boolean; capacity: number; activeSubs: number; presentToday: number; posRevenueMonth: number }[] }
export interface Dispatch { dest_mess_name: string | null; items: string | null; scheduled_at: string | null; driver_name: string | null; id: string; item_name: string; quantity: number; unit: string; status: string; destination_mess_id: string | null; notes: string | null; created_at: string; messes?: Pick<Mess,'name'> | null }

export interface MealPlan { id: string; name: string; meals_included: string[] | string; price_monthly: number | string; price_per_meal: number | string; absence_credit: boolean }
export interface MemberRecord { id: string; name: string; phone: string | null; plan_id: string | null; plan_name: string | null; status: string; billing_mode: string; last_contract_end: string | null; price_monthly: number | string; meals_included: string[] | string; contracts?: import('@/products/mess/FixedContractHistory').ContractHistoryEntry[] }
export interface InvoiceRecord extends CreditInvoice { subscriber_phone: string | null; plan_name: string | null; present_count: number; absent_count: number; credits: string | number; status: string }

export interface AttendanceGrid { date: string; totalSubscribers: number; presentCount: number; absentCount: number; grid: { subscriber_id: string; name: string; plan_name: string | null; billing_mode: string; meals: Record<MealType, { included: boolean; status: string | null }> }[] }
export interface MenuSlotRecord { id: string; day_of_week: number; meal_type: MealType; portions: number; notes: string | null; dishes: (string | { id: string })[] }
export interface MenuWeekRecord { id: string | null; status: string; slots: MenuSlotRecord[] }

export interface KitchenTicket { id: string; created_at: string; status: string; customer_name: string | null; items: { qty: number; dish_name: string }[] }
export interface RoomTab { room_number: string; total_orders: number; last_order_time: string; total_due: string | number; orders: { id: string; amount: number; time: string; status: string }[] }
export interface TabSettlement { ordersCleared: number; settledAmount: string | number }
export interface OrderReceipt { orderId: string }
export type PublicDish = DishRecord & { price: number }
export interface PublicMenu { messInfo: { name: string; address: string | null }; dishes: PublicDish[] }
export interface RestaurantDashboard { totalOrders: number; todayRevenue: number; activeOrders: number; avgOrderValue: number; occupiedTables: number; totalTables: number; staffOnDuty: number; tipsCollected: number; totalExpenses: number; netProfit: number; breakdown: { dineIn: number; takeaway: number; delivery: number }; recentFeedbacks: { rating: number; comments: string; createdAt: string; orderNumber: string }[] }
export interface OrderAuditEntry { id: string; fromStatus: string | null; toStatus: string; changedBy: string; reason: string | null; createdAt: string }
export interface LocationAuditEntry extends OrderAuditEntry { orderId: string; orderNumber: string; tableNumber: string }
export interface AttendanceTrend { date: string; present: number; absent: number }
export interface RevenueTrend { date: string; revenue: number }
export interface ChannelBreakdown { dineIn: number; takeaway: number; delivery: number; qrOrders?: number }
/** Optional restaurant aggregates are absent on the fixed-pilot report endpoint. */
export interface AnalyticsReport {
    subscribers: { active: number; total: number };
    attendance: { byMeal: { meal_type: string; present: number; absent: number }[] };
    tasks: { total: number; completed: number; inProgress: number };
    workers: number;
    timelineTrend: AttendanceTrend[];
    revenue: { thisMonth?: number; paidInvoices?: number; unpaidInvoices?: number; outstandingDues?: number; memberCreditLiability?: number; subRevenue?: number; currentPeriodRevenue?: number; currentPeriodOrders?: number; currentAOV?: number; revenueGrowth?: number; ordersGrowth?: number; aovGrowth?: number; posRevenue?: number; restaurantRevenue?: number; revenueTrend?: RevenueTrend[] };
    restaurant?: { lifetimeOrders?: number; totalTables?: number; todayOrders?: number; activeOrders?: number; peakHours?: number[]; revenueByDayOfWeek?: number[]; timelineBreakdown?: ChannelBreakdown };
}
