import {existsSync, readFileSync, writeFileSync, renameSync, mkdirSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {homedir} from 'node:os'
import {pathToFileURL} from 'node:url'

const demoSettings={tracker:'sample',portal:'123',lead:'lead',active:'active',review:'review'}
const marker='HospitalityOS snapshot · '
const products={messmaster:'MessMaster',dinemaster:'DineMaster',stayserve:'StayServe'}

const fields='pipeline,dealstage,hs_next_activity_date,notes_next_activity_date,hos_hospitalityos_product,hos_pilot_acknowledgment,hos_pilot_start,hos_pilot_expiry,hos_pilot_review_date,hos_pilot_outcome,hos_pilot_success_criterion,hos_pilot_feedback'
const day=t=>new Date(t+19800000).toISOString().slice(0,10)
function date(s,local=false){
  if(!s)return ''
  if(/^\d{4}-\d\d-\d\d$/.test(s))return s
  const t=Number(s)||Date.parse(s)
  return Number.isFinite(t)?(local?day(t):new Date(t).toISOString().slice(0,10)):''
}
export function report(deals,now=Date.now(),settings=demoSettings){
  const stages=[settings.lead,'qualifiedtobuy','appointmentscheduled','presentationscheduled','decisionmakerboughtin',settings.active,settings.review,'contractsent','closedwon','closedlost']
  const today=day(now), queue=[], rows=[], seen=new Set()
  let missing=0
  const counts=Object.fromEntries(Object.keys(products).map(k=>[k,{open:0,active:0,review:0,won:0,lost:0,due:0}]))
  for(const {id,properties:p} of deals){
    if(p.pipeline!=='default'||seen.has(id))continue
    if(!/^\d+$/.test(id))throw Error('Unexpected deal ID')
    seen.add(id)
    const key=p.hos_hospitalityos_product, i=stages.indexOf(p.dealstage)
    if(!Object.hasOwn(products,key)||i<0){missing++;continue}
    const c=counts[key]
    if(i>=8){c[i===8?'won':'lost']++;continue}
    c.open++
    const reasons=[]
    const next=date(p.notes_next_activity_date||p.hs_next_activity_date,true)
    if(!next||next<=today)reasons.push(next?'follow-up due':'schedule next activity')
    if(i===4||i===5||i===6){
      if(p.hos_pilot_acknowledgment!=='confirmed')reasons.push('confirm acknowledgment before testing')
      if(!p.hos_pilot_success_criterion?.trim())reasons.push('agree success criterion')
    }
    if(i===5||i===6){
      if(i===5)c.active++
      else c.review++
      const start=date(p.hos_pilot_start), end=date(p.hos_pilot_expiry), review=date(p.hos_pilot_review_date)
      if(!start||!end||start>=end||start>today)reasons.push('check pilot dates')
      else if(end<=today)reasons.push('expiry reached, confirm closeout')
      else {
        if(!review||review<start||review>=end)reasons.push('schedule review before expiry')
        else if(review<=today)reasons.push('review due')
        if(Date.parse(end)-Date.parse(today)<=172800000)reasons.push('expires within two days')
        else if(today>=date(String((Date.parse(start)+Date.parse(end))/2))&&!p.hos_pilot_feedback?.trim())reasons.push('midpoint feedback due')
      }
      if(i===6&&!['passed','stopped'].includes(p.hos_pilot_outcome))reasons.push('review feedback and retest')
      if(p.hos_pilot_outcome==='stopped')reasons.push('stop testing and record decision')
    }
    if(reasons.length){
      c.due++
      queue.push(products[key]+' · '+reasons.join(', ')+'\nhttps://app-na2.hubspot.com/contacts/'+settings.portal+'/record/0-3/'+id)
    }
  }
  for(const [k,c] of Object.entries(counts))rows.push(products[k]+' — '+Object.entries(c).map(([l,v])=>v+' '+l).join(' · '))
  return {summary:marker+today+' IST\n'+rows.join('\n')+'\n'+missing+' need product or stage checks. Due counts include missing next actions.',queue,total:queue.length+missing}
}
async function request(url,token,body){
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'}
  if(url.startsWith('https://api.notion.com/'))headers['Notion-Version']='2025-09-03'
  const r=await fetch(url,{headers,redirect:'error',method:body?'PATCH':'GET',body:body&&JSON.stringify(body),signal:AbortSignal.timeout(20000)})
  if(!r.ok)throw Error(new URL(url).host+' HTTP '+r.status)
  return r.json()
}
export async function sync(hub,notion,send=request,save=()=>{},settings){
  if (!settings && send===request) throw Error('Run connect.sh to set workspace IDs')
  const {tracker}=settings??demoSettings
  const deals=[], cursors=new Set()
  let after=''
  do{
    if(cursors.has(after))throw Error('Repeated page')
    cursors.add(after)
    const page=await send('https://api.hubapi.com/crm/v3/objects/deals?limit=100&properties='+fields+(after?'&after='+encodeURIComponent(after):''),hub)
    deals.push(...page.results)
    after=page.paging?.next?.after
  }while(after)
  const result=report(deals,Date.now(),settings)
  save(result)
  const base='https://api.notion.com/v1/blocks/'
  const blocks=await send(base+tracker+'/children?page_size=100',notion)
  const matches=blocks.results.filter(b=>b.type==='paragraph'&&b.paragraph.rich_text.map(t=>t.plain_text).join('').startsWith(marker))
  if(blocks.has_more||matches.length!==1)throw Error('Check dedicated snapshot paragraph')
  const block=matches[0]
  if(block.paragraph.rich_text.map(t=>t.plain_text).join('')!==result.summary){
    await send(base+block.id,notion,{paragraph:{rich_text:[{type:'text',text:{content:result.summary}}]}})
  }
  return result
}
const dir=homedir()+'/.local/state/hos-sales'
function notify(message){spawnSync('/usr/bin/notify-send',['HospitalityOS sales',message],{timeout:5000})}
function save({summary,queue,total}){
  mkdirSync(dir,{recursive:true,mode:0o700})
  const file=dir+'/follow-ups.txt'
  writeFileSync(file+'.new',[summary,...queue].join('\n\n')+'\n',{mode:0o600})
  renameSync(file+'.new',file)
  if(total)notify(total+' deals need review. Open '+file)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const credentials=homedir()+"/.config/hos-sales"
    if(!existsSync(credentials+"/hubspot")||!existsSync(credentials+"/notion")){
      console.log("Offline reminder only. Integration credentials missing.")
      notify("Check the HubSpot board for follow-ups. The saved list is a snapshot until both integrations are connected.")
      process.exit(0)
    }
    const token=name=>readFileSync(credentials+'/'+name,'utf8').trim()
    const [portal,tracker,lead,active,review]=token('workspace').split(/\s+/)
    if(!/^\d+$/.test(portal)||!/^([a-f\d]{32}|[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(tracker)||
       ![lead,active,review].every(id=>/^\d+$/.test(id))||new Set([lead,active,review]).size!==3)
      throw Error('Check workspace IDs in connect.sh')
    const result=await sync(token('hubspot'),token('notion'),request,save,{portal,tracker,lead,active,review})
    console.log(result.summary)
  }catch(e){
    console.error('Refresh failed:',e.message)
    notify('Refresh failed. Check the sales timer and integration access.')
    process.exitCode=1
  }
}
