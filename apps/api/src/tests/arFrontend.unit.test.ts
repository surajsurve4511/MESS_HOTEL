/** Frontend/backend AR validation parity; no services or browser. Codex, 2026-10-01. */
import { describe, expect, it } from 'vitest'
import { isModelUrl } from '../../../workspace/src/features/ar/arModel'
import { isValidArAssetUrl } from '../lib/arAssets.js'
import { filterDemoMenu, formatINR } from '../../../workspace/src/features/ar/demoMenu'

describe('guest model URL validation agrees with the server', () => {
  it.each([
    '/models/demo-thali.glb', '/models/hotel_1/paneer.v2.glb', '/models/chai.usdz',
    'https://assets.example.com/dish.glb?token=abc%3D', 'https://assets.example.com/DISH.GLB',
    '//assets.example.com/dish.glb', '/models/../dish.glb', '/models/%2e%2e/dish.glb',
    'https://:@assets.example.com/dish.glb', 'https:///assets.example.com/dish.glb',
    'https://assets.example.com/dish%0a.glb', 'http://assets.example.com/dish.glb',
    'javascript:alert(1)', 'data:model/gltf-binary,AAA', '/models/.hidden.glb',
    '/models/dish.glb?x=1', 'https://assets.example.com/dish.glb#x', null, 42, '',
  ])('uses the same safety rules for %j', value => {
    expect(isModelUrl(value, 'glb')).toBe(isValidArAssetUrl(value, 'glb'))
    expect(isModelUrl(value, 'usdz')).toBe(isValidArAssetUrl(value, 'usdz'))
  })
})

describe('sample menu browsing', () => {
  it('finds ingredients case insensitively and respects category filters', () => {
    expect(filterDemoMenu(' PANEER ', 'Mains').map(dish => dish.id)).toEqual(['thali'])
    expect(filterDemoMenu('paneer', 'Beverages')).toEqual([])
    expect(filterDemoMenu('', 'All dishes')).toHaveLength(3)
    expect(filterDemoMenu('missing-dish', 'All dishes')).toEqual([])
  })
  it('formats sample amounts as Indian rupees', () => {
    expect(formatINR(25000)).toBe('₹25,000')
  })
})
