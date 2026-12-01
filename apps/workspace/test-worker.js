import supabaseAdmin from '../api/src/platform/data/supabase.js';

async function run() {
    const { data: orgs } = await supabaseAdmin.from('organizations').select('*').limit(1);
    const orgId = orgs[0].id;
    
    const { data: messes } = await supabaseAdmin.from('messes').select('*').eq('org_id', orgId).limit(1);
    const messId = messes[0].id;
    
    const { data: profile } = await supabaseAdmin.from('profiles').insert({ org_id: orgId, name: 'Test Worker' }).select('id').single();
    
    const { data: worker, error: workerErr } = await supabaseAdmin.from('workers').insert({ mess_id: messId, profile_id: profile.id, salary_monthly: 1000 }).select().single();
    
    console.log('Inserted worker:', worker);
    console.log('Insert error:', workerErr);
    
    const { data: fetchedWorker, error: fetchErr } = await supabaseAdmin
        .from('workers')
        .select('*, profiles!profile_id(name), messes!inner(org_id)')
        .eq('id', worker.id)
        .single();
        
    console.log('Fetched worker:', fetchedWorker);
    console.log('Fetch error:', fetchErr);
    process.exit(0);
}
run();
