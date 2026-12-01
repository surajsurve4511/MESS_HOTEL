import 'dotenv/config';
import supabaseAdmin from '../platform/data/supabase.js';

async function updateExistingRoles() {
    console.log('Fetching existing roles...');
    const { data: roles, error } = await supabaseAdmin.from('roles').select('id, name, permissions');
    
    if (error) {
        console.error('Error fetching roles:', error);
        return;
    }

    console.log(`Found ${roles.length} roles. Updating permissions...`);

    const defaultPolicies = {
        'owner': { 'iam:*': true, 'orders:*': true, 'menu:*': true },
        'admin': { 'iam:*': true, 'orders:*': true, 'menu:*': true },
        'manager': { 'iam:AssignUser': true, 'orders:*': true, 'menu:*': true },
        'chef': { 'orders:TransitionKitchen': true, 'menu:UpdateAvailability': true },
        'staff': { 'orders:TransitionFloor': true, 'service:ReceiveAlerts': true },
        'waiter': { 'orders:TransitionFloor': true, 'service:ReceiveAlerts': true },
        'cashier': { 'orders:TransitionBilling': true },
    };

    for (const role of roles) {
        const roleKey = role.name.toLowerCase();
        let newPerms = { ...(role.permissions || {}) };
        
        if (defaultPolicies[roleKey]) {
            newPerms = { ...newPerms, ...defaultPolicies[roleKey] };
        } else {
            // Unrecognized role, give minimum or custom
        }

        if (role.permissions?.all === true || role.permissions?.['*'] === true) {
             newPerms['iam:*'] = true;
             newPerms['orders:*'] = true;
             newPerms['menu:*'] = true;
        }

        const { error: updateError } = await supabaseAdmin
            .from('roles')
            .update({ permissions: newPerms })
            .eq('id', role.id);
            
        if (updateError) {
            console.error(`Failed to update role ${role.name}:`, updateError);
        } else {
            console.log(`Updated role: ${role.name}`);
        }
    }
    
    console.log('Finished updating roles.');
}

updateExistingRoles().catch(console.error);
