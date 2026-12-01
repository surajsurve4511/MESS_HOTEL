import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

async function test() {
  // Try inserting an invoice with month="2026-06"
  const orgRes = await supabaseAdmin.from('organizations').insert({ name: 'Test Org' }).select().single();
  const orgId = orgRes.data.id;
  const messRes = await supabaseAdmin.from('messes').insert({ org_id: orgId, name: 'Test Mess' }).select().single();
  const messId = messRes.data.id;
  const profRes = await supabaseAdmin.from('profiles').insert({ org_id: orgId, name: 'Test User' }).select().single();
  const subRes = await supabaseAdmin.from('subscribers').insert({ mess_id: messId, profile_id: profRes.data.id, status: 'active' }).select().single();
  
  const insertRes = await supabaseAdmin.from('invoices').insert({
    subscriber_id: subRes.data.id,
    mess_id: messId,
    month: '2026-06',
    status: 'generated'
  }).select();
  console.log('Inserted:', insertRes.data, insertRes.error);

  const get1 = await supabaseAdmin.from('invoices').select('*').eq('subscriber_id', subRes.data.id).eq('month', '2026-06');
  console.log('Get 2026-06:', get1.data, get1.error);

  const get2 = await supabaseAdmin.from('invoices').select('*').eq('subscriber_id', subRes.data.id).eq('month', '2026-06-01');
  console.log('Get 2026-06-01:', get2.data, get2.error);
}
test().catch(console.error);
