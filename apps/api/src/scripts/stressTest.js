import { createClient } from '@supabase/supabase-js';
import 'dotenv/config';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function floodDatabase() {
    console.log('Fetching an active mess and its tables...');
    const { data: messes } = await supabase.from('messes').select('id, org_id');
    if (!messes || messes.length === 0) {
        console.error('No mess found');
        return;
    }
    
    let messId = messes[0].id;
    let tables = null;
    
    for (const mess of messes) {
        const { data: t } = await supabase.from('restaurant_tables').select('id').eq('mess_id', mess.id).limit(5);
        if (t && t.length > 0) {
            messId = mess.id;
            tables = t;
            break;
        }
    }
    
    if (!tables) {
        console.log('No tables found, creating some tables for mess', messId);
        const { data: insertedTables, error: tErr } = await supabase.from('restaurant_tables').insert([
            { mess_id: messId, table_number: 'T1', capacity: 4 },
            { mess_id: messId, table_number: 'T2', capacity: 4 },
            { mess_id: messId, table_number: 'T3', capacity: 2 }
        ]).select('id');
        
        if (tErr) {
            console.error('Failed to create tables:', tErr);
            return;
        }
        tables = insertedTables;
    }

    const orgId = messes.find(m => m.id === messId).org_id;

    const { data: menu } = await supabase.from('dishes').select('id, est_cost_per_portion').eq('org_id', orgId).limit(10);
    if (!menu || menu.length === 0) {
        console.log('No dishes found, creating some dishes for org', orgId);
        const { data: insertedDishes, error: dErr } = await supabase.from('dishes').insert([
            { org_id: orgId, name: 'Stress Test Burger', est_cost_per_portion: 150, category: 'Main', is_veg: false },
            { org_id: orgId, name: 'Stress Test Fries', est_cost_per_portion: 80, category: 'Sides', is_veg: true },
            { org_id: orgId, name: 'Stress Test Coke', est_cost_per_portion: 50, category: 'Beverages', is_veg: true }
        ]).select('id, est_cost_per_portion');

        if (dErr) {
            console.error('Failed to create dishes:', dErr);
            return;
        }
        menu.push(...insertedDishes);
    }

    const numOrders = 500;
    console.log(`Starting stress test: inserting ${numOrders} orders for mess ${messId}...`);
    
    const BATCH_SIZE = 50;
    let successful = 0;

    for (let i = 0; i < numOrders; i += BATCH_SIZE) {
        const batchSize = Math.min(BATCH_SIZE, numOrders - i);
        const batchPromises = [];
        
        for (let j = 0; j < batchSize; j++) {
            batchPromises.push((async () => {
                const table = tables[Math.floor(Math.random() * tables.length)];
                
                // 1. Create session
                const { data: session, error: sessionErr } = await supabase
                    .from('table_sessions')
                    .insert({ table_id: table.id, mess_id: messId, expires_at: new Date(Date.now() + 86400000).toISOString() })
                    .select('id').single();
                
                if (sessionErr) {
                    console.error('Session Error:', sessionErr);
                    return;
                }

                // 2. Create order
                const statuses = ['pending', 'confirmed', 'preparing', 'ready', 'served', 'paid'];
                const status = statuses[Math.floor(Math.random() * statuses.length)];
                
                const { data: order, error: orderErr } = await supabase
                    .from('restaurant_orders')
                    .insert({
                        mess_id: messId,
                        session_id: session.id,
                        table_id: table.id,
                        order_number: `ST-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                        status: status,
                        total_amount: 0,
                        customer_name: 'Stress Test'
                    }).select('id').single();
                
                if (orderErr) {
                    console.error('Order Error:', orderErr);
                    return;
                }

                // 3. Create items
                const numItems = Math.floor(Math.random() * 3) + 1;
                let total = 0;
                const itemsToInsert = [];
                for (let k = 0; k < numItems; k++) {
                    const dish = menu[Math.floor(Math.random() * menu.length)];
                    const qty = Math.floor(Math.random() * 3) + 1;
                    total += dish.est_cost_per_portion * qty;
                    itemsToInsert.push({
                        order_id: order.id,
                        dish_id: dish.id,
                        quantity: qty,
                        unit_price: dish.est_cost_per_portion,
                        subtotal: dish.est_cost_per_portion * qty,
                        status: status === 'pending' ? 'pending' : (status === 'preparing' ? 'preparing' : 'ready')
                    });
                }

                const { error: itemsErr } = await supabase.from('restaurant_order_items').insert(itemsToInsert);
                if (itemsErr) {
                    console.error('Items Error:', itemsErr);
                    return;
                }
                const { error: updErr } = await supabase.from('restaurant_orders').update({ total_amount: total }).eq('id', order.id);
                if (updErr) {
                    console.error('Update Error:', updErr);
                    return;
                }
                successful++;
            })());
        }

        await Promise.all(batchPromises);
        console.log(`Processed ${i + batchSize}/${numOrders} (${successful} successful)`);
    }
    
    console.log('Stress test completed.');
}

floodDatabase().catch(console.error);
