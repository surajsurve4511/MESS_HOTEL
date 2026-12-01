import { expect, it } from 'vitest'
import { businessDate } from '@hospitalityos/contracts/business-date'
it('keeps expense dates on the location calendar across midnight and year rollover', () => {
  expect(businessDate('Asia/Kolkata', new Date('2026-10-27T18:29:59Z'))).toBe('2026-10-27')
  expect(businessDate('Asia/Kolkata', new Date('2026-10-27T18:30:00Z'))).toBe('2026-10-28')
  expect(businessDate('UTC', new Date('2026-10-27T18:30:00Z'))).toBe('2026-10-27')
  expect(businessDate('Asia/Kolkata', new Date('2026-12-31T20:00:00Z'))).toBe('2027-01-01')
})
