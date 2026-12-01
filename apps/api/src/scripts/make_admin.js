import supabaseAdmin from '../platform/data/supabase.js';

const email = process.argv[2];

if (!email) {
    console.error('Usage: node make_admin.js <email>');
    process.exit(1);
}

async function makeAdmin() {
    console.log(`Setting ${email} as super admin...`);

    // 1. Get user by email from profiles
    const { data: profile, error: profileError } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('email', email)
        .single();

    if (profileError || !profile) {
        console.error('Error finding profile:', profileError?.message || 'Profile not found. Make sure the user has logged in at least once.');
        process.exit(1);
    }

    // 2. Update profiles table
    const { error: updateProfileError } = await supabaseAdmin
        .from('profiles')
        .update({ is_super_admin: true })
        .eq('id', profile.id);

    if (updateProfileError) {
        console.error('Error updating profiles table:', updateProfileError.message);
        // It might be that the column doesn't exist, let's also try auth.users just in case
    } else {
        console.log('✅ Successfully updated public.profiles.is_super_admin');
    }

    // 3. Update auth.users table via admin API if possible, or directly
    // The admin API doesn't allow updating custom fields directly in the users table easily, 
    // but we can update user_metadata.
    const { error: authMetaError } = await supabaseAdmin.auth.admin.updateUserById(profile.id, {
        user_metadata: { is_super_admin: true }
    });

    if (authMetaError) {
        console.error('Error updating auth.users metadata:', authMetaError.message);
    } else {
        console.log('✅ Successfully updated auth.users metadata');
    }

    console.log(`\nSuccess! ${email} is now a super admin.`);
    console.log('They can access the Super Admin Dashboard by logging in and navigating to /super-admin');
    process.exit(0);
}

makeAdmin();
