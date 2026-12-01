-- MessMaster Pro — Seed Data
-- Demo organization, messes, and sample data

-- Insert demo organization
INSERT INTO organizations (id, name) VALUES
    ('a0000000-0000-0000-0000-000000000001', 'Demo Mess Organization')
ON CONFLICT (id) DO NOTHING;

-- Insert demo owner profile (password: admin123)
INSERT INTO profiles (id, org_id, name, email, phone, password_hash, language_pref) VALUES
    ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001',
     'Admin Owner', 'admin@messmaster.com', '+91 98765 43210',
     '$2a$12$LQv3c1yqBo9SkvXS7QTJPOoSN.aPoGvFj1QJiY4.WJZ/cMwjAXGDi', 'en')
ON CONFLICT (id) DO NOTHING;

-- Set owner
UPDATE organizations SET owner_id = 'b0000000-0000-0000-0000-000000000001'
WHERE id = 'a0000000-0000-0000-0000-000000000001';

-- Insert owner role
INSERT INTO roles (id, org_id, name, permissions, is_system) VALUES
    ('c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001',
     'Owner', '{"all": true}', true)
ON CONFLICT (id) DO NOTHING;

-- Assign role
INSERT INTO user_mess_roles (user_id, role_id, granted_by) VALUES
    ('b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001',
     'b0000000-0000-0000-0000-000000000001')
ON CONFLICT DO NOTHING;

-- Insert demo messes
INSERT INTO messes (id, org_id, name, address, capacity) VALUES
    ('d0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001',
     'Mess A - Hostel Block 1', '123 College Road, Pune', 150),
    ('d0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001',
     'Mess B - PG Complex', '456 MG Road, Pune', 80),
    ('d0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001',
     'Mess C - Community Kitchen', '789 Station Road, Pune', 200)
ON CONFLICT (id) DO NOTHING;

-- Demo dishes
INSERT INTO dishes (id, org_id, name, category, is_veg, prep_time_mins, est_cost_per_portion) VALUES
    ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Dal Tadka', 'Dal', true, 25, 18.00),
    ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'Aloo Gobi', 'Sabzi', true, 20, 15.00),
    ('e0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'Chapati', 'Bread', true, 15, 5.00),
    ('e0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', 'Jeera Rice', 'Rice', true, 20, 12.00),
    ('e0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000001', 'Paneer Butter Masala', 'Sabzi', true, 30, 35.00),
    ('e0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000001', 'Mixed Veg Raita', 'Salad', true, 10, 8.00)
ON CONFLICT (id) DO NOTHING;

-- Demo ingredients
INSERT INTO ingredients (id, org_id, name, unit, category, is_central) VALUES
    ('f0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Toor Dal', 'kg', 'dry', true),
    ('f0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'Rice (Basmati)', 'kg', 'dry', true),
    ('f0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'Wheat Flour (Atta)', 'kg', 'dry', true),
    ('f0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', 'Onion', 'kg', 'fresh', false),
    ('f0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000001', 'Potato', 'kg', 'fresh', false),
    ('f0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000001', 'Cooking Oil', 'litre', 'dry', true),
    ('f0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000001', 'Paneer', 'kg', 'dairy', false),
    ('f0000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000001', 'Curd', 'kg', 'dairy', false)
ON CONFLICT (id) DO NOTHING;

SELECT 'Seed data inserted successfully!' AS result;
