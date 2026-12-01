/** Regressions for the routed MessMaster Dues screen, not legacy FinancePage. */
import {beforeEach,expect,it,vi} from 'vitest'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
const fixture=vi.hoisted(()=>({plansError:false,plansLoading:false,invoiceError:true,invoiceData:undefined as unknown,refetch:vi.fn()}))
vi.mock('@/stores/authStore',()=>({useAuthStore:()=>({activeMess:{id:'test-location'},user:{id:'test-owner'},organization:{id:'test-org',owner_id:'test-owner'}})}))
vi.mock('@/lib/api',()=>({subscribersApi:{},billingApi:{}}))
vi.mock('@tanstack/react-query',()=>({
 useQueryClient:()=>({invalidateQueries:vi.fn()}),
 useQuery:({queryKey}:{queryKey:string[]})=>queryKey[0]==='invoices'
  ?{data:fixture.invoiceData,isLoading:false,isError:fixture.invoiceError,refetch:fixture.refetch}
  :{data:[],isLoading:queryKey[0]==='plans'&&fixture.plansLoading,isError:queryKey[0]==='plans'&&fixture.plansError,refetch:vi.fn()},
 useMutation:()=>({mutate:vi.fn(),isPending:false}),
}))
vi.mock('../MemberStatement',()=>({default:()=>null}))
vi.mock('../CollectionModal',()=>({default:()=>null}))
vi.mock('../FixedContractModal',()=>({default:()=>null}))
vi.mock('../FixedContractHistory',()=>({default:()=>null}))
vi.mock('../CancellationModal',()=>({default:()=>null}))
vi.mock('../CreditNoteControl',()=>({default:()=>null}))
vi.mock('../RefundControl',()=>({default:()=>null}))
vi.mock('../InvoiceLedger',()=>({default:()=>null,invoiceSettlementLabel:()=> 'Balance due'}))
import SubscribersPage from './SubscribersPage'
const renderDues=()=>renderToStaticMarkup(createElement(SubscribersPage,{section:'billing'}))
beforeEach(()=>{fixture.plansError=false;fixture.plansLoading=false;fixture.invoiceError=true;fixture.invoiceData=undefined;fixture.refetch.mockReset()})
it('shows a read failure with retry instead of a false empty invoice list on the actual Dues route',()=>{
 const html=renderDues()
 expect(html).toContain('Invoices could not be loaded')
 expect(html).toContain('Retry')
 expect(html).not.toContain('No invoices')
})
it('hides stale invoice balances and receipt actions when the latest read failed',()=>{
 fixture.invoiceData=[{id:'invoice',subscriber_name:'STALE PRIVATE MEMBER',remainingPaise:50000}]
 const html=renderDues()
 expect(html).toContain('Invoices could not be loaded')
 expect(html).not.toContain('STALE PRIVATE MEMBER')
 expect(html).not.toContain('Record / review receipt')
})
it('shows the empty state only after a successful empty invoice read',()=>{
 fixture.invoiceError=false;fixture.invoiceData=[]
 const html=renderDues()
 expect(html).toContain('No invoices')
 expect(html).not.toContain('Invoices could not be loaded')
})
it('renders a verified existing invoice on the routed Dues screen',()=>{
 fixture.invoiceError=false
 fixture.invoiceData=[{id:'invoice',subscriber_name:'TEST ONLY verified member',remainingPaise:50000}]
 const html=renderDues()
 expect(html).toContain('TEST ONLY verified member')
 expect(html).toContain('Record / review receipt')
 expect(html).not.toContain('No invoices')
})

it('keeps member creation hidden while plans are loading',()=>{
 fixture.plansLoading=true
 const html=renderToStaticMarkup(createElement(SubscribersPage,{section:'members'}))
 expect(html).toContain('Loading members and plans')
 expect(html).not.toContain('Add Member')
})
it('failed plans show retry instead of false empty state or member creation',()=>{
 fixture.plansError=true
 for(const section of ['members','plans'] as const){
  const html=renderToStaticMarkup(createElement(SubscribersPage,{section}))
  expect(html).toContain('Members and plans could not be verified')
  expect(html).toContain('Retry')
  expect(html).not.toContain('No meal plans')
  expect(html).not.toContain('Add Member')
 }
})
