/** Illustrative menu for the public, backend-free AR demonstration. Codex, 2026-10-01. */
import type { ARDish } from './arModel'

export interface DemoDish extends ARDish {
  price: number
  category: 'Mains' | 'Desserts' | 'Beverages'
  description: string
  portion: string
  ingredients: string
  allergens: string
}

export const demoMenu: DemoDish[] = [
  { id: 'thali', name: 'The courtyard thali', category: 'Mains', price: 395, portion: 'One generous plate',
    description: 'A little of everything. Paneer curry, golden dal, fragrant rice and warm rotis, brought together on one plate.',
    ingredients: 'Paneer curry · dal · rice · rotis · pickle', allergens: 'Sample recipe contains milk and wheat.', ar_model_url: '/models/demo-thali.glb' },
  { id: 'gulab-jamun', name: 'Warm gulab jamun', category: 'Desserts', price: 145, portion: 'Two pieces',
    description: 'Soft golden dumplings in a cardamom-scented syrup. The sweetest way to linger a little longer.',
    ingredients: 'Milk solids · cardamom syrup · pistachio', allergens: 'Sample recipe contains milk, wheat and nuts.', ar_model_url: '/models/demo-gulab-jamun.glb' },
  { id: 'chai', name: 'Slow-brewed masala chai', category: 'Beverages', price: 85, portion: 'One cup · 180 ml',
    description: 'Black tea simmered with milk, ginger and whole spices. A familiar comfort, freshly brewed for you.',
    ingredients: 'Black tea · milk · ginger · cardamom', allergens: 'Sample recipe contains milk.', ar_model_url: '/models/demo-chai.glb' },
]

/** Filter the illustrative menu without changing its original order. */
export function filterDemoMenu(query: string, category: string): DemoDish[] {
  const term = query.trim().toLowerCase()
  return demoMenu.filter(dish => (category === 'All dishes' || dish.category === category)
    && `${dish.name} ${dish.description} ${dish.ingredients}`.toLowerCase().includes(term))
}

export const formatINR = (amount: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
}).format(amount)
