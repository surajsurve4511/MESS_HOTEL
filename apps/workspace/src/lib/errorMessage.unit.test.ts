import { expect, it } from 'vitest'
import { errorMessage } from './errorMessage'

it('preserves verified error messages and uses the operation fallback for unknown failures', () => {
    expect(errorMessage(new Error('Payment rejected'), 'Try again')).toBe('Payment rejected')
    expect(errorMessage({ message: 'Stock unavailable' })).toBe('Stock unavailable')
    expect(errorMessage('Connection interrupted')).toBe('Connection interrupted')
    for (const value of [null, undefined, 42, {}, { message: 7 }, { message: '' }]) {
        expect(errorMessage(value, 'Could not save')).toBe('Could not save')
    }
    expect(errorMessage(undefined)).toBe('Request failed')
})
