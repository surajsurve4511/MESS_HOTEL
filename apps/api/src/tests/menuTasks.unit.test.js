/** Deterministic menu-task identity, canonical names and timezone semantics. */
import { expect, it } from 'vitest';
import { canonicalMenuSlots, buildMenuTasks } from '../operations/staff/menuTasks.js';
const slotId = '10000000-0000-4000-8000-000000000001', dishId = '20000000-0000-4000-8000-000000000001';
const slot = { id: slotId, day_of_week: 1, meal_type: 'lunch', portions: 20, dishes: [dishId] };
const options = { org: 'org', actor: 'actor', messId: 'location', startDate: '2026-10-05', timezone: 'Asia/Kolkata', slots: [slot], dishes: [{ id: dishId, name: 'Canonical Thali' }] };
it('resolves legacy ID-bearing objects but ignores client-stored names', () => {
    expect(canonicalMenuSlots([{ ...slot, dishes: [{ id: dishId, name: 'untrusted name' }] }])[0].dishes).toEqual([dishId]);
    expect(() => canonicalMenuSlots([{ ...slot, dishes: [{ name: 'unverified' }] }])).toThrow();
});
it('builds meaningful descriptions with the correct location-time instant', () => {
    const tasks = buildMenuTasks(options); expect(tasks).toHaveLength(2);
    expect(tasks[0].description).toContain('Canonical Thali'); expect(tasks[0].due_at).toBe('2026-10-05T06:30:00.000Z');
    expect(buildMenuTasks({ ...options, timezone: 'UTC' })[0].due_at).toBe('2026-10-05T12:00:00.000Z');
});
it('retries retain task identities across staff accounts and do not collide across businesses/types', () => {
    const original = buildMenuTasks(options), retry = buildMenuTasks({ ...options, actor: 'other' });
    expect(retry.map(task => task.id)).toEqual(original.map(task => task.id)); expect(original[0].id).not.toBe(original[1].id);
    expect(buildMenuTasks({ ...options, org: 'other' })[0].id).not.toBe(original[0].id);
});
it('Sunday is six days after Monday and zero portions do not create work', () => {
    expect(buildMenuTasks({ ...options, slots: [{ ...slot, day_of_week: 7 }] })[0].due_at).toBe('2026-10-11T06:30:00.000Z');
    expect(buildMenuTasks({ ...options, slots: [{ ...slot, portions: 0 }] })).toEqual([]);
});
it('missing or foreign canonical dish reads cannot create tasks', () => { expect(() => buildMenuTasks({ ...options, dishes: [] })).toThrow(); });
it('invalid dates and unconfigured timezones cannot create misleading due instants', () => {
    expect(() => buildMenuTasks({ ...options, startDate: '2026-02-30' })).toThrow(); expect(() => buildMenuTasks({ ...options, timezone: 'unknown' })).toThrow();
});
