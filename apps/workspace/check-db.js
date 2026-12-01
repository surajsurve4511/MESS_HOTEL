// One-off script to check/seed demo account
// Now uses Supabase Auth (no more bcrypt/password_hash)
import supabaseAdmin from '../api/src/platform/data/supabase.js';

async function checkAndSeed() {
    try {
        // Check if admin profile exists
        const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('id, email, org_id')
            .eq('email', 'admin@messmaster.com')
            .single();

        if (!profile) {
            console.log('Admin user not found. Creating via Supabase Auth...');

            // Create auth user
            const { data: authUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
                email: 'admin@messmaster.com',
                password: process.env.TEST_USER_PASSWORD,
                email_confirm: true,
                user_metadata: { name: 'Admin' },
            });

            if (authError) {
                console.error('Auth create error:', authError.message);
                process.exit(1);
            }

            // Create org
            const { data: org } = await supabaseAdmin
                .from('organizations')
                .insert({ name: 'Demo Organization' })
                .select('id')
                .single();

            // Create profile
            await supabaseAdmin.from('profiles').insert({
                id: authUser.user.id,
                org_id: org.id,
                name: 'Admin',
                email: 'admin@messmaster.com',
                phone: '1234567890',
            });

            // Set org owner
            await supabaseAdmin
                .from('organizations')
                .update({ owner_id: authUser.user.id })
                .eq('id', org.id);

            console.log('✅ Created admin@messmaster.com with password: Admin@123');
        } else {
            console.log('Admin user exists:', profile.email);
            console.log('Org ID:', profile.org_id);

            // Reset password to Admin@123
            const { error: resetError } = await supabaseAdmin.auth.admin.updateUserById(profile.id, {
                password: process.env.TEST_USER_PASSWORD,
            });

            if (resetError) {
                console.log('Could not reset password (user might not be in auth.users):', resetError.message);
            } else {
                console.log('✅ Password reset to: Admin@123');
            }
        }

        process.exit(0);
    } catch (err) {
        console.error('Error:', err);
        process.exit(1);
    }
}

checkAndSeed();
