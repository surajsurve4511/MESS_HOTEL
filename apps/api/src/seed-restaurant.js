/** Manual development helper. Credentials must be supplied through the environment.
 * Author: Codex. Updated: 2026-10-14. Never log credentials.
 */
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const requiredEnvironment = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'TEST_RESTAURANT_EMAIL', 'TEST_RESTAURANT_PASSWORD', 'TEST_STAFF_PASSWORD'];
for (const name of requiredEnvironment) {
    if (!process.env[name]?.trim()) throw new Error(`Missing required environment variable: ${name}`);
}


const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function createDemoRestaurant() {
    console.log('Creating DineMaster comprehensive demo account...');

    // 1. Create auth user
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
        email: process.env.TEST_RESTAURANT_EMAIL,
        password: process.env.TEST_RESTAURANT_PASSWORD,
        email_confirm: true,
        user_metadata: {
            name: 'Restaurant Admin',
            org_type: 'restaurant',
        },
    });

    if (authError && !authError.message.includes('already been registered')) {
        console.error('Auth error:', authError.message);
        return;
    }

    // Get user id (whether newly created or existing)
    const { data: { users } } = await supabase.auth.admin.listUsers();
    const user = users.find(u => u.email === process.env.TEST_RESTAURANT_EMAIL);
    if (!user) {
        console.error('Could not find admin user');
        return;
    }
    const userId = user.id;
    console.log('User ID:', userId);

    // Clean up existing demo data to prevent duplicates on re-run
    await supabase.from('organizations').delete().eq('name', 'DineMaster Demo Restaurant');

    // 2. Create organization
    const { data: org, error: orgError } = await supabase
        .from('organizations')
        .insert({ name: 'DineMaster Demo Restaurant', type: 'restaurant', approval_status: 'active' })
        .select('id')
        .single();

    if (orgError) { console.error('Org error:', orgError); return; }
    console.log('Created org:', org.id);

    // 3. Set owner
    await supabase.from('organizations').update({ owner_id: userId }).eq('id', org.id);

    // 4. Create profile (upsert)
    await supabase.from('profiles').upsert({
        id: userId,
        org_id: org.id,
        name: 'Restaurant Admin',
        email: 'admin@dinemaster.com',
        language_pref: 'en',
    });

    // 5. Create Roles
    const roles = [
        { org_id: org.id, name: 'Owner', permissions: { all: true }, is_system: true },
        { org_id: org.id, name: 'Manager', permissions: { 'orders:manage': true, 'inventory:manage': true }, is_system: false },
        { org_id: org.id, name: 'Chef', permissions: { 'orders:TransitionKitchen': true }, is_system: false },
        { org_id: org.id, name: 'Waiter', permissions: { 'orders:TransitionFloor': true }, is_system: false }
    ];
    
    const { data: createdRoles } = await supabase.from('roles').insert(roles).select('id, name');
    const ownerRole = createdRoles.find(r => r.name === 'Owner');

    if (ownerRole) {
        await supabase.from('user_mess_roles').insert({
            user_id: userId,
            role_id: ownerRole.id,
            granted_by: userId,
        });
    }

    // 6. Create restaurant outlet (mess)
    const { data: outlet } = await supabase
        .from('messes')
        .insert({ org_id: org.id, name: 'Main Outlet - Downtown', address: 'MG Road, Pune', capacity: 60, is_active: true })
        .select('id')
        .single();

    console.log('Created outlet:', outlet.id);

    // 7. Create Floors & Tables
    const { data: mainFloor } = await supabase.from('restaurant_floors')
        .insert({ mess_id: outlet.id, name: 'Main Hall', sort_order: 0 }).select('id').single();

    const { data: outdoor } = await supabase.from('restaurant_floors')
        .insert({ mess_id: outlet.id, name: 'Outdoor', sort_order: 1 }).select('id').single();

    const tables = [];
    for (let i = 1; i <= 8; i++) {
        tables.push({
            mess_id: outlet.id, floor_id: mainFloor.id, table_number: `T${i}`, capacity: i <= 4 ? 4 : 6, shape: i <= 4 ? 'square' : 'rectangular',
        });
    }
    for (let i = 9; i <= 12; i++) {
        tables.push({
            mess_id: outlet.id, floor_id: outdoor.id, table_number: `T${i}`, capacity: 4, shape: 'round',
        });
    }
    await supabase.from('restaurant_tables').insert(tables);

    // 8. Create Ingredients
    const ingredientsData = [
        { org_id: org.id, name: 'Chicken', unit: 'kg', category: 'fresh' },
        { org_id: org.id, name: 'Paneer', unit: 'kg', category: 'dairy' },
        { org_id: org.id, name: 'Basmati Rice', unit: 'kg', category: 'dry' },
        { org_id: org.id, name: 'Onions', unit: 'kg', category: 'fresh' },
        { org_id: org.id, name: 'Tomatoes', unit: 'kg', category: 'fresh' },
        { org_id: org.id, name: 'Garlic', unit: 'kg', category: 'fresh' },
        { org_id: org.id, name: 'Cooking Oil', unit: 'litre', category: 'dry' },
        { org_id: org.id, name: 'Milk', unit: 'litre', category: 'dairy' }
    ];
    const { data: ingredients } = await supabase.from('ingredients').insert(ingredientsData).select('id, name');

    // Add inventory for outlet
    const inventoryData = ingredients.map(ing => ({
        mess_id: outlet.id,
        ingredient_id: ing.id,
        current_stock: Math.floor(Math.random() * 50) + 10,
        reorder_threshold: 5
    }));
    await supabase.from('mess_inventory').insert(inventoryData);

    // 9. Create Dishes (Fixed schema fields)
    const dishesData = [
        { org_id: org.id, name: 'Paneer Butter Masala', category: 'Main Course', est_cost_per_portion: 280, is_veg: true, notes: 'Rich and creamy paneer in tomato-butter gravy', prep_time_mins: 20 },
        { org_id: org.id, name: 'Chicken Biryani', category: 'Biryani', est_cost_per_portion: 320, is_veg: false, notes: 'Hyderabadi style dum biryani with tender chicken', prep_time_mins: 30 },
        { org_id: org.id, name: 'Dal Makhani', category: 'Main Course', est_cost_per_portion: 220, is_veg: true, notes: 'Slow cooked black lentils in butter cream', prep_time_mins: 15 },
        { org_id: org.id, name: 'Tandoori Chicken', category: 'Starters', est_cost_per_portion: 350, is_veg: false, notes: 'Marinated chicken cooked in tandoor', prep_time_mins: 25 },
        { org_id: org.id, name: 'Veg Manchurian', category: 'Starters', est_cost_per_portion: 200, is_veg: true, notes: 'Indo-Chinese crispy vegetable balls in tangy sauce', prep_time_mins: 15 },
        { org_id: org.id, name: 'Garlic Naan', category: 'Breads', est_cost_per_portion: 60, is_veg: true, notes: 'Fresh tandoor baked naan with garlic', prep_time_mins: 5 },
        { org_id: org.id, name: 'Cold Coffee', category: 'Beverages', est_cost_per_portion: 120, is_veg: true, notes: 'Blended iced coffee with cream', prep_time_mins: 5 },
    ];
    const { data: dishes } = await supabase.from('dishes').insert(dishesData).select('id, name');

    // 10. Link Dish Ingredients (Recipe costing)
    const dishIngredientsData = [];
    const paneer = ingredients.find(i => i.name === 'Paneer');
    const tomatoes = ingredients.find(i => i.name === 'Tomatoes');
    const pbm = dishes.find(d => d.name === 'Paneer Butter Masala');
    
    if (pbm && paneer && tomatoes) {
        dishIngredientsData.push(
            { dish_id: pbm.id, ingredient_id: paneer.id, qty_per_portion: 0.200, unit: 'kg' },
            { dish_id: pbm.id, ingredient_id: tomatoes.id, qty_per_portion: 0.150, unit: 'kg' }
        );
    }
    if (dishIngredientsData.length > 0) {
        await supabase.from('dish_ingredients').insert(dishIngredientsData);
    }

    // 11. Create Dish Variants (e.g. Half / Full for Biryani)
    const biryani = dishes.find(d => d.name === 'Chicken Biryani');
    if (biryani) {
        await supabase.from('dish_variants').insert([
            { dish_id: biryani.id, name: 'Half', price: 180, is_default: false, sort_order: 1 },
            { dish_id: biryani.id, name: 'Full', price: 320, is_default: true, sort_order: 2 }
        ]);
    }

    // 12. Create Modifier Groups & Options (e.g. Spice Level)
    const { data: modGroup } = await supabase.from('modifier_groups').insert({
        org_id: org.id, name: 'Spice Level', selection_type: 'single', min_select: 1, max_select: 1, is_required: true
    }).select('id').single();

    if (modGroup) {
        await supabase.from('modifier_options').insert([
            { group_id: modGroup.id, name: 'Mild', price_add: 0, is_default: false, sort_order: 1 },
            { group_id: modGroup.id, name: 'Medium', price_add: 0, is_default: true, sort_order: 2 },
            { group_id: modGroup.id, name: 'Extra Spicy', price_add: 0, is_default: false, sort_order: 3 },
        ]);

        if (pbm) {
            await supabase.from('dish_modifier_groups').insert({ dish_id: pbm.id, group_id: modGroup.id });
        }
        if (biryani) {
            await supabase.from('dish_modifier_groups').insert({ dish_id: biryani.id, group_id: modGroup.id });
        }
    }

    // 13. Create Suppliers
    await supabase.from('suppliers').insert([
        { org_id: org.id, name: 'Fresh Farms Produce', phone: '9876543210', type: 'local', items_supplied: 'Vegetables' },
        { org_id: org.id, name: 'City Meats', phone: '9876543211', type: 'local', items_supplied: 'Chicken' }
    ]);

    // 14. Create Customers
    await supabase.from('restaurant_customers').insert([
        { org_id: org.id, name: 'Rahul Sharma', phone: '9998887776', total_visits: 5, total_spent: 2500 },
        { org_id: org.id, name: 'Priya Patel', phone: '9998887775', total_visits: 2, total_spent: 850 }
    ]);

    // 15. Create Daily Expenses
    await supabase.from('daily_expenses').insert([
        { mess_id: outlet.id, category: 'Groceries', description: 'Weekly vegetables', amount: 4500, payment_method: 'upi' },
        { mess_id: outlet.id, category: 'Utilities', description: 'Electricity bill', amount: 2100, payment_method: 'bank_transfer' }
    ]);

    // 16. Create Staff (Profiles + Workers)
    const staffEmails = ['chef@dinemaster.com', 'waiter@dinemaster.com'];
    for (const email of staffEmails) {
        const name = email.split('@')[0];
        const { data: sAuth } = await supabase.auth.admin.createUser({
            email, password: process.env.TEST_STAFF_PASSWORD, email_confirm: true, user_metadata: { name, org_type: 'restaurant' }
        });
        if (sAuth && sAuth.user) {
            await supabase.from('profiles').upsert({ id: sAuth.user.id, org_id: org.id, name, email });
            const roleName = email.includes('chef') ? 'Chef' : 'Waiter';
            const roleId = createdRoles.find(r => r.name === roleName)?.id;
            
            await supabase.from('workers').insert({
                mess_id: outlet.id,
                profile_id: sAuth.user.id,
                role_id: roleId,
                salary_monthly: 15000,
                status: 'active'
            });
            
            if (roleId) {
                await supabase.from('user_mess_roles').insert({
                    user_id: sAuth.user.id, role_id: roleId, mess_id: outlet.id, granted_by: userId
                });
            }
        }
    }

    console.log('\n✅ Comprehensive DineMaster demo account generated successfully!');
}

createDemoRestaurant().catch(console.error);
