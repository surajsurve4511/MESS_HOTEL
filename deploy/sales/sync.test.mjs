import test from 'node:test'
import assert from 'node:assert/strict'
import {report,sync} from './sync.mjs'
const fixture=(p={},id='1')=>({id,properties:{pipeline:'default',dealstage:'active',hos_hospitalityos_product:'messmaster',hos_pilot_acknowledgment:'confirmed',hos_pilot_success_criterion:'sample',hos_pilot_start:'2026-12-01',hos_pilot_review_date:'2026-12-12',hos_pilot_expiry:'2026-12-15',notes_next_activity_date:'2026-12-20',...p}})
const run=(date,p)=>report([fixture(p)],Date.parse('2026-12-'+date+'T00:00Z'))
for(const k of ['messmaster','dinemaster','stayserve']){
  test(k+' lifecycle',()=>{
    const p={hos_hospitalityos_product:k}
    assert.equal(run('07',p).total,0)
    assert.match(run('08',p).queue[0],/midpoint/)
    assert.match(run('12',p).queue[0],/review due/)
    assert.match(run('13',p).queue[0],/expires within/)
    assert.match(run('15',p).queue[0],/expiry reached/)
    for(const dealstage of ['closedwon','closedlost'])assert.equal(run('18',{...p,dealstage}).total,0)
  })
}
test('India midnight and incomplete entries',()=>{
  const a=fixture({hos_pilot_start:null,hos_pilot_acknowledgment:'pending',notes_next_activity_date:'2026-12-02'})
  const r=report([a,a,fixture({pipeline:'else'},'2')],Date.parse('2026-12-01T18:30Z'))
  assert.equal(r.total,1)
  assert.match(r.queue[0],/follow-up due.*acknowledgment.*check pilot dates/)
})
test('pagination, isolation, idempotence and no private fields in Notion',async()=>{
  let writes=0,plain_text='HospitalityOS snapshot · old'
  const send=async(url,token,body)=>{
    if(token==='h'){
      assert.ok(url.startsWith('https://api.hubapi.com/'))
      return url.includes('after=')?{results:[fixture({hos_pilot_feedback:'secret'},'2')]}:{results:[fixture()],paging:{next:{after:'2'}}}
    }
    assert.ok(url.startsWith('https://api.notion.com/'))
    if(body){writes++;plain_text=body.paragraph.rich_text[0].text.content;return}
    return {results:[{type:'paragraph',id:'target',paragraph:{rich_text:[{plain_text}]}}]}
  }
  await sync('h','n',send);await sync('h','n',send)
  assert.equal(writes,1);assert.match(plain_text,/2 open/);assert.doesNotMatch(plain_text,/secret|hubspot.com/)
})
test('missing target prevents writes',async()=>{
  await assert.rejects(sync('h','n',async()=>({results:[]})),/snapshot paragraph/)
})
test('errors stop refresh before publishing',async()=>{
  await assert.rejects(sync('h','n',async()=>{throw Error('offline')}),/offline/)
})

test('configured workspace IDs drive the active count and private link',()=>{
  const result=report([fixture({dealstage:'42'})],Date.parse('2026-12-15T12:00Z'),{portal:'789',lead:'41',active:'42',review:'43'})
  assert.match(result.summary,/1 active/)
  assert.match(result.queue[0],/contacts\/789\/record/)
})
