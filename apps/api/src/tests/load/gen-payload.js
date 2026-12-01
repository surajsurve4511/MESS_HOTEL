import supabaseAdmin from '../../platform/data/supabase.js';
import fs from 'fs';

async function generate() {
    const { data } = await supabaseAdmin.from('messes').select('id').limit(10);
    fs.writeFileSync('messes.csv', 'messId\n' + data.map(d => d.id).join('\n'));
    console.log("Done");
}
generate();
