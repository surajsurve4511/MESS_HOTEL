/** Canonical, replay-safe menu task payloads. Codex, 2026-10-16. */
import { createHash } from 'node:crypto';
import { z } from 'zod';
const mealTimes = { breakfast: '07:30', lunch: '12:00', snacks: '16:30', dinner: '19:30' };
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const slotSchema = z.object({ id: z.uuid(), day_of_week: z.number().int().min(1).max(7),
    meal_type: z.enum(['breakfast','lunch','snacks','dinner']), portions: z.number().int().nonnegative().nullish(),
    dishes: z.array(z.uuid()).max(50) });

/** Accept UUIDs and historical ID-bearing objects, never trust client-stored dish names. */
export function canonicalMenuSlots(slots) {
    return z.array(z.unknown()).max(28).parse(slots).map(value => {
        const raw = z.object({ dishes: z.unknown().optional() }).passthrough().parse(value);
        const dishes = typeof raw.dishes === 'string' ? JSON.parse(raw.dishes) : raw.dishes ?? [];
        return slotSchema.parse({ ...raw, dishes: z.array(z.unknown()).parse(dishes)
            .map(dish => typeof dish === 'string' ? dish : z.object({ id: z.uuid() }).parse(dish).id) });
    });
}

/** Stable UUIDv8 task identity makes concurrent retries conflict on the existing primary key. */
function taskId(org, slot, type) {
    const bytes = createHash('sha256').update(JSON.stringify(['menu-task-v1', org, slot, type])).digest().subarray(0, 16);
    bytes[6] = (bytes[6] & 15) | 128; bytes[8] = (bytes[8] & 63) | 128;
    const value = bytes.toString('hex');
    return `${value.slice(0,8)}-${value.slice(8,12)}-${value.slice(12,16)}-${value.slice(16,20)}-${value.slice(20)}`;
}

/** Build current canonical descriptions and a timezone-correct due instant; do not overwrite existing tasks. */
export function buildMenuTasks({ org, actor, messId, startDate, timezone, slots, dishes }) {
    z.iso.date().parse(startDate);
    if (!['Asia/Kolkata','UTC'].includes(timezone)) throw new Error('Unsupported location timezone');
    const names = new Map(dishes.map(dish => [dish.id, dish.name]));
    return slots.filter(slot => slot.dishes.length && (slot.portions ?? 50) > 0).flatMap(slot => {
        if (slot.dishes.some(id => !names.has(id))) throw new Error('Menu contains unavailable dishes');
        const due = new Date(`${startDate}T${mealTimes[slot.meal_type]}:00${timezone === 'UTC' ? 'Z' : '+05:30'}`);
        due.setUTCDate(due.getUTCDate() + slot.day_of_week - 1);
        return ['meal_prep','meal_serve'].map(type => ({ id: taskId(org, slot.id, type), mess_id: messId, type,
            title: `${type === 'meal_prep' ? 'Prepare' : 'Serve'} ${slot.meal_type} — ${weekdays[slot.day_of_week - 1]}`,
            description: `${type === 'meal_prep' ? 'Cook' : 'Serve'}: ${slot.dishes.map(id => names.get(id)).join(', ')}\nPortions: ${slot.portions ?? 50}`,
            priority: type === 'meal_prep' ? 'high' : 'normal', status: 'open', due_at: due.toISOString(),
            linked_menu_slot_id: slot.id, created_by: actor }));
    });
}
