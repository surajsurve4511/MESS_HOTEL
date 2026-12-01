/// <reference types="node" />
/** Node-only structural regressions: real component SSR + parsed CSS, not visual/browser acceptance. */
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {existsSync,readFileSync} from 'node:fs'
import {parse} from 'postcss'

const fixture=vi.hoisted(()=>({busy:false,queryError:false,grid:[] as unknown[]}))
vi.mock('@/stores/authStore',()=>({useAuthStore:()=>({activeMess:{id:'site'},user:{id:'actor'},organization:{id:'org'}})}))
vi.mock('@/lib/api',()=>({ApiError:class extends Error {},attendanceApi:{grid:vi.fn(),mark:vi.fn(),bulkMark:vi.fn()}}))
vi.mock('./fixedPilotApi',()=>({fixedPilotApi:{}}))
vi.mock('@tanstack/react-query',()=>({
 useQueryClient:()=>({invalidateQueries:vi.fn()}),
 useQuery:({queryKey}:{queryKey:unknown[]})=>queryKey[0]==='attendance-grid'
  ?{data:{grid:fixture.grid},isLoading:false}
  :{data:[],error:fixture.queryError?Error('Synthetic session read failure'):null},
 useMutation:()=>({mutate:vi.fn(),isPending:fixture.busy}),
}))
import MealSessions from './MealSessions'
import FixedContractModal from './FixedContractModal'
import {fixedDraftKey,saveFixedDraft} from './fixedContractClient'
import AttendancePage from './pages/AttendancePage'

function cssDeclarations(selector:string) {
 const file=new URL('./forms.css',import.meta.url)
 const css=parse(existsSync(file)?readFileSync(file,'utf8'):'')
 const declarations:Record<string,string>={}
 css.walkRules(rule=>{if(rule.selectors.includes(selector))rule.walkDecls(decl=>{declarations[decl.prop]=decl.value})})
 return declarations
}
function tags(html:string,tag:string) {return html.match(new RegExp(`<${tag}\\b[^>]*>`,'g'))??[]}
function expectStyledControls(html:string) {
 for(const control of [...tags(html,'input'),...tags(html,'select')]) {
  expect(control.includes('class="input-field"'),control).toBe(!control.includes('type="checkbox"'))
 }
}
beforeEach(()=>{
 fixture.busy=false;fixture.queryError=false;fixture.grid=[]
 const storage=new Map<string,string>()
 vi.stubGlobal('sessionStorage',{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value),removeItem:(key:string)=>storage.delete(key)})
 vi.stubGlobal('fetch',vi.fn(()=>{throw Error('Network forbidden in structural tests')}))
})
afterEach(()=>vi.unstubAllGlobals())

it('meal service groups styled controls into responsive stacked fields and wrapping action rows',()=>{
 const html=renderToStaticMarkup(createElement(MealSessions,{messId:'site',date:'2026-10-20',members:[]}))
 expectStyledControls(html)
 expect(html.match(/class="mess-field-grid"/g)).toHaveLength(2)
 expect(html.match(/class="mess-form-actions"/g)).toHaveLength(2)
 expect(html).toMatch(/<div class="mess-field-grid"><label>Meal/)
 expect(html).toMatch(/<div class="mess-field-grid"><label>Session/)
 const grid=cssDeclarations('.mess-field-grid')
 expect(grid.display).toBe('grid')
 expect(grid['grid-template-columns']).toBe('repeat(auto-fit, minmax(min(100%, 15rem), 1fr))')
 expect(grid.gap).toBeTruthy()
 expect(cssDeclarations('.mess-field-grid > label')).toMatchObject({display:'flex','flex-direction':'column','min-width':'0'})
 expect(cssDeclarations('.mess-field-grid .input-field')).toMatchObject({'min-width':'0','max-width':'100%'})
 expect(cssDeclarations('.mess-form-actions')).toMatchObject({display:'flex','flex-wrap':'wrap'})
 expect(cssDeclarations('.mess-form-actions > button')).toMatchObject({'white-space':'normal','max-width':'100%'})
 // Guard the original empty selection/pending states while changing only layout.
 expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Redeem meal<\/button>/)
 fixture.busy=true;fixture.queryError=true
 const busy=renderToStaticMarkup(createElement(MealSessions,{messId:'site',date:'2026-10-20',members:[]}))
 expect(busy).toMatch(/<button[^>]*disabled=""[^>]*>Create session<\/button>/)
 expect(busy).toContain('role="alert">Synthetic session read failure')
 expect(vi.mocked(fetch)).not.toHaveBeenCalled()
})

it('fixed contracts have a bounded dialog with stationary header/footer and a scrollable form body',()=>{
 const props={messId:'site',plans:[],onClose:vi.fn()}
 const html=renderToStaticMarkup(createElement(FixedContractModal,props))
 expect(html).not.toContain('hos-content')
 expect(html).not.toContain('hos-form')
 expect(html).toMatch(/<section class="modal-panel mess-fixed-contract" role="dialog" aria-modal="true" aria-labelledby="fixed-contract-title">/)
 expect(html).toMatch(/<header class="modal-header">.*fixed-contract-title.*<\/header><form[^>]*><div class="modal-body">/)
 expect(html).toMatch(/<fieldset class="mess-field-grid mess-contract-fields">/)
 expect(html).toMatch(/<\/div><footer class="modal-footer mess-form-actions"><button.*Create contract and bill.*Close<\/button><\/footer><\/form>/)
 expectStyledControls(html)
 expect(tags(html,'input').filter(tag=>tag.includes('type="checkbox"'))).toHaveLength(2)
 expect(html.match(/class="mess-checkbox"/g)).toHaveLength(2)
 expect(cssDeclarations('.mess-fixed-contract')).toMatchObject({'max-width':'680px','max-height':'calc(100dvh - 32px)'})
 expect(cssDeclarations('.mess-fixed-contract > form')).toMatchObject({display:'flex','flex-direction':'column','min-height':'0',overflow:'hidden'})
 expect(cssDeclarations('.mess-fixed-contract .modal-header')).toMatchObject({'flex-shrink':'0'})
 expect(cssDeclarations('.mess-fixed-contract .modal-footer')).toMatchObject({'flex-shrink':'0','margin-top':'0'})
 expect(cssDeclarations('.mess-fixed-contract .modal-body')).toMatchObject({'overflow-y':'auto','min-height':'0'})
 expect(cssDeclarations('.mess-contract-fields')).toMatchObject({border:'0',padding:'0',margin:'0','min-width':'0'})
 expect(cssDeclarations('.mess-field-grid > .mess-checkbox')).toMatchObject({'flex-direction':'row','align-items':'flex-start','grid-column':'1 / -1'})
 expect(cssDeclarations('.mess-checkbox > input[type="checkbox"]')).toMatchObject({width:'auto','flex-shrink':'0'})
 // Renewal keeps its minimum date and omits replacement identity fields.
 const renewal=renderToStaticMarkup(createElement(FixedContractModal,{...props,member:{id:'member',name:'Synthetic renewal',lastEndsOn:'2026-10-31'}}))
 expect(renewal).toContain('min="2026-11-01"')
 expect(renewal).not.toContain('Member name')
 // A stored uncertain credit purchase still locks its fields and exposes the saved retry in the footer.
 const id='10000000-0000-4000-8000-000000000001'
 saveFixedDraft(sessionStorage,fixedDraftKey('actor','org',id),{key:id,messId:id,planId:id,name:'Synthetic pending',phone:'',startsOn:'2026-10-01',endsOn:'2026-10-31',creditReason:'Synthetic owner approval',expectedTerms:{name:'Fixed fee',pricePaise:300000,meals:['lunch']}})
 const pending=renderToStaticMarkup(createElement(FixedContractModal,{...props,messId:id}))
 expect(pending).toMatch(/<fieldset[^>]*disabled=""/)
 expect(pending).toContain('Retry saved request')
 expect(pending).toContain('minLength="5" maxLength="500"')
 expectStyledControls(pending)
 expect(vi.mocked(fetch)).not.toHaveBeenCalled()
})

it('attendance uses equal meal cell padding, a defined surface token and wrapping date navigation',()=>{
 const meals=Object.fromEntries(['breakfast','lunch','snacks','dinner'].map(meal=>[meal,{included:meal!=='snacks',status:meal==='lunch'?'present':null}]))
 fixture.grid=[{subscriber_id:'fixed',name:'Synthetic fixed',billing_mode:'fixed_period_v1',meals},{subscriber_id:'legacy',name:'Synthetic legacy',billing_mode:'legacy',meals}]
 const html=renderToStaticMarkup(createElement(AttendancePage))
 expect(html).toContain('class="mess-attendance-date-nav"')
 expect(cssDeclarations('.mess-attendance-date-nav')).toMatchObject({display:'flex','align-items':'center','flex-wrap':'wrap',gap:'12px','margin-bottom':'24px'})
 const rows=html.match(/<tbody>(.*?)<\/tbody>/)?.[1].match(/<tr\b[^>]*>(.*?)<\/tr>/g)??[]
 expect(rows).toHaveLength(fixture.grid.length)
 for(const row of rows) {
  const cells=tags(row,'td').slice(1)
  expect(cells).toHaveLength(4)
  for(const cell of cells)expect(cell).toBe('<td class="mess-attendance-cell">')
 }
 expect(cssDeclarations('.mess-attendance-cell')).toMatchObject({padding:'10px 16px','text-align':'center'})
 expect(html).not.toContain('--color-bg-secondary')
 expect(html).toContain('var(--color-bg-elevated)')
 const defined=new Set<string>()
 parse(readFileSync(new URL('../../index.css',import.meta.url),'utf8')).walkDecls(decl=>{if(decl.prop.startsWith('--'))defined.add(decl.prop)})
 expect(defined.has('--color-bg-elevated')).toBe(true)
 expect(rows[0]).toContain('Served')
 expect(rows[0]).toContain('Use meal service above')
 expect(rows[0]).not.toContain('<button')
 expect(rows[1]).toContain('<button')
 expect(html.match(/disabled=""[^>]*title="Mark all present"/g)).toHaveLength(4)
 // Ensure the parsed stylesheet is actually wired in and cannot spill onto unrelated forms.
 for(const [file,stylesheet] of [['MealSessions.tsx','./forms.css'],['FixedContractModal.tsx','./forms.css'],['pages/AttendancePage.tsx','../forms.css']]) {
  expect(readFileSync(new URL(file,import.meta.url),'utf8')).toContain(`import '${stylesheet}'`)
 }
 parse(readFileSync(new URL('./forms.css',import.meta.url),'utf8')).walkRules(rule=>{
  for(const selector of rule.selectors)expect(selector.startsWith('.mess-'),selector).toBe(true)
 })
 expect(vi.mocked(fetch)).not.toHaveBeenCalled()
})
