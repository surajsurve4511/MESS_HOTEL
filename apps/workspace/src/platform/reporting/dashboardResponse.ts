/** Validate mess-dashboard fields before rendering API data. Codex, 2026-10-02. */
import { z } from 'zod'

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const money = z.number().finite()
const attendance = z.object({ present: count, absent: count })
const quantity = z.union([z.number().finite(), z.string().regex(/^-?\d+(?:\.\d+)?$/)])

/** Required rendering fields; analytics-only additions are intentionally ignored. */
const dashboardResponseSchema = z.object({
  subscribers: z.object({ active: count, total: count }),
  attendance: attendance.extend({ byMeal: z.array(attendance.extend({ meal_type: z.string() })) }),
  tasks: z.object({ total: count, completed: count, inProgress: count }),
  inventory: z.object({ outOfStock: count, lowStock: count }),
  revenue: z.object({ thisMonth: money, outstandingDues: money, paidInvoices: count, unpaidInvoices: count, memberCreditLiability:money.nonnegative().optional() }),
  workers: count,
  dishes: count,
  timelineTrend: z.array(attendance.extend({ date: z.iso.date() })),
  recentTransactions: z.array(z.object({
    type: z.string(), qty: quantity, created_at: z.iso.datetime({ offset: true }),
    ingredient_name: z.string().nullable().optional(), unit: z.string().nullable().optional(),
  })),
})

/**
 * Parse unknown analytics data using the endpoint's timelineTrend field.
 * @param response - Untrusted API JSON.
 * @returns Validated fields consumed by the mess dashboard.
 * @throws Error with a safe retry message for incomplete or malformed data.
 */
export function parseDashboardResponse(response: unknown) {
  const parsed = dashboardResponseSchema.safeParse(response)
  if (!parsed.success) throw new Error('Dashboard response could not be verified. Please retry.')
  return parsed.data
}
