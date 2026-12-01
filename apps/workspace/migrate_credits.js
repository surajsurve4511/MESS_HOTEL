// One-off migration script - creates task_credits table
// This is now a legacy script since table creation should be done via Supabase dashboard or migrations
import supabaseAdmin from '../api/src/platform/data/supabase.js';

try {
    const { error } = await supabaseAdmin.rpc('exec_sql', {
        sql: `CREATE TABLE IF NOT EXISTS task_credits (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            worker_id UUID REFERENCES workers(id) ON DELETE CASCADE,
            task_id UUID REFERENCES tasks(id) ON DELETE CASCADE,
            credits INT NOT NULL DEFAULT 0,
            task_type VARCHAR(50),
            earned_at TIMESTAMPTZ DEFAULT NOW(),
            month DATE NOT NULL DEFAULT date_trunc('month', CURRENT_DATE)
        )`
    });
    if (error) {
        console.log('Note: Use the Supabase dashboard SQL editor to run DDL migrations instead.');
        console.error('Error:', error.message);
    } else {
        console.log('✅ task_credits table created');
    }
} catch (err) {
    console.error('Error:', err.message);
    console.log('💡 Tip: Run DDL statements directly in the Supabase SQL editor.');
}
