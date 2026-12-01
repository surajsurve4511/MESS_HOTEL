/** Actual guest history/customization render regressions; no browser/network. Codex, 2026-10-09. */
import { expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
vi.mock('@/hooks/useRealtime', () => ({ useOrderTracking: () => ({ orderStatus:null, etaMins:null, unavailable:false }) }))
vi.mock('@/features/ar/DishARPreview', () => ({ default: () => null }))
import { CustomerOrderHistory } from './QRMenuPage'
import DishCustomizationModal from '@/components/restaurant/DishCustomizationModal'
it.each([['served','Enjoy your meal!'],['bill_requested','Bill requested'],['billed','Bill ready'],['paid','Payment recorded'],['completed','Order completed']])('history keeps %s tracking/feedback mounted', (status,label) => {
 const html=renderToStaticMarkup(createElement(CustomerOrderHistory,{orders:[{orderId:'fixture',orderNumber:'TEST ONLY',total:105,itemCount:1,placedAt:'2026-10-09T10:00:00Z',status}],tableNumber:'1',sessionToken:'synthetic',onStatusChange:()=>{},onNewOrder:()=>{}}))
 expect(html).toContain(label)
 expect(html).not.toContain('Waiting for confirmation')
})
it('an explicitly zero-priced variant does not fall back to the base price',()=>{
 const html=renderToStaticMarkup(createElement(DishCustomizationModal,{dish:{id:'fixture',name:'TEST ONLY',price:100,variants:[{id:'zero',name:'Free sample',price:0,is_default:true}]},onAdd:()=>{},onClose:()=>{}}))
 expect(html).toContain('₹0')
 expect(html).not.toContain('₹100')
})
