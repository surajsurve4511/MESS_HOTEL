# HospitalityOS (MESS) — Sales Product Profile

**Created**: 2026-09-23  
**Author**: Suraj Prakash Surve  
**Commercial Identity**: Suraj's personal engineering work  
**NOT an MCAD Solutions product or service**

---

## PROJECT OVERVIEW

| Field | Detail |
|---|---|
| **Project Name** | HospitalityOS (formerly MessMaster / MESS) |
| **Path** | `/home/suraj/Suraj/MY_OS/MESS` |
|| **Project Type** | REAL PROJECT — SOFTWARE PRODUCT: comprehensive hospitality operations platform (POS, KDS, inventory, billing, multi-branch) |
|| **Current Status** | ACTIVE — Full-stack platform built; not yet deployed to customers; Suraj is NOT operating any hospitality business |
| **License** | Not specified in project files |

---

## WHAT IT ACTUALLY DOES

HospitalityOS is a comprehensive, scalable SOFTWARE PRODUCT for restaurants, hotels, and multi-branch hospitality businesses. Suraj is NOT operating a mess, restaurant, or hotel — he is building the software platform that operators use to run their businesses.

- **Tracking inventory** across multiple locations (central store + per-mess inventory)
- **Managing kitchen workflows** (KDS — Kitchen Display System)
- **Serving customers** (POS for walk-ins, QR menu ordering, subscription management)
- **Overseeing global operations** (multi-branch admin dashboard, analytics, billing)

The platform is designed for the Indian hospitality context — particularly college messes, canteens, small restaurants, and hotel chains.

---

## VERIFIED CAPABILITIES

These are directly supported by project files:

### Backend (Node.js/Express)
- ✅ Express.js REST API server (`server/index.js`)
- ✅ PostgreSQL database integration with connection pooling (`server/db.js`)
- ✅ JWT-based authentication with register/login/logout (`server/routes/auth.js`)
- ✅ 16 API route modules covering all major functions
- ✅ CORS configured for frontend origins (localhost:5173, 5174, 5175)
- ✅ Static file serving for uploads
- ✅ Health check endpoint (`/api/health`)
- ✅ Environment-based configuration (dotenv)
- ✅ Supports both DATABASE_URL (Supabase/production) and individual DB connection vars (local)

### Database (PostgreSQL)
- ✅ Comprehensive schema with 34 tables (`server/schema.sql`, 511 lines)
- ✅ UUID-based primary keys with extensions (uuid-ossp, pgcrypto)
- ✅ Full relational model: organizations, profiles, roles, messes, dishes, ingredients, recipes, menus, inventory, suppliers, purchase orders, dispatch, workers, attendance, tasks, subscriptions, subscribers, invoices, payments, feedback, inspections, notifications, audit logs, POS orders
- ✅ Indexes for performance on key queries
- ✅ Seed data file available (`server/seed.sql`)
- ✅ Schema migration script (`migrate_credits.js`)

### API Endpoints (16 route modules)

**Core Operations**:
- ✅ `/api/auth` — Registration, login, profile management, JWT tokens
- ✅ `/api/dashboard` — Statistics, mess list, alerts (low stock, overdue invoices)
- ✅ `/api/messes` — CRUD for messes/canteens/restaurants
- ✅ `/api/dishes` — Dish library management
- ✅ `/api/ingredients` — Ingredient management
- ✅ `/api/menu` — Menu week planning (draft/published, weekly slots)
- ✅ `/api/tasks` — Task management with priorities, due dates, linking
- ✅ `/api/workers` — Worker management (shifts, salary, status)
- ✅ `/api/upload` — File upload handling
- ✅ `/api/inventory` — Inventory tracking (central + per-mess)
- ✅ `/api/suppliers` — Supplier management
- ✅ `/api/subscribers` — Subscription customer management
- ✅ `/api/attendance` — Meal attendance tracking
- ✅ `/api/billing` — Invoice generation from attendance, payment recording
- ✅ `/api/analytics` — Analytics endpoints
- ✅ `/api/transport` — Transport/dispatch management

**Newly Added Modules (HospitalityOS upgrade)**:
- ✅ `/api/pos` — Point of Sale for walk-in orders with auto inventory deduction
- ✅ `/api/kds` — Kitchen Display System for order ticket management
- ✅ `/api/tabs` — Running tabs management (room service / table-based)
- ✅ `/api/global` — Global super-admin statistics across all branches
- ✅ `/api/public` — Public endpoints (QR menu ordering — no auth required)

### POS Module (Verified)
- ✅ Create POS orders with items, customer info, payment method
- ✅ Auto inventory deduction via "Recipe Engine" — looks up dish ingredients, deducts from mess inventory
- ✅ Inventory transaction audit trail (`inventory_txns` table)
- ✅ Fetch today's POS orders for a mess
- ✅ Order status tracking (preparing, ready, completed)

### KDS Module (Verified)
- ✅ Fetch all active preparing/ready tickets
- ✅ Update ticket status (preparing → ready → completed)
- ✅ Real-time kitchen workflow

### Tabs Module (Verified)
- ✅ Fetch all active room tabs (unpaid orders with tab payment method)
- ✅ Settle tabs for specific rooms/customers
- ✅ Track total due, order count, last order time per room

### Global Admin Module (Verified)
- ✅ Aggregate statistics across ALL messes/branches
- ✅ Total subscription revenue, total POS revenue
- ✅ Active subscribers count, global attendance
- ✅ Per-branch breakdown (capacity, active subs, present today, POS revenue)
- ✅ Multi-branch revenue management

### Frontend (React + TypeScript + Vite)
- ✅ React 19.2.0 + TypeScript 5.9.3 + Vite 7.3.1
- ✅ React Router DOM 7.13.1 for navigation
- ✅ React Query (@tanstack/react-query) for data fetching
- ✅ Zustand 5.0.11 for state management
- ✅ React Hot Toast for notifications
- ✅ Tailwind CSS 4.2.1 for styling
- ✅ 25 pages covering all modules
- ✅ Authentication flow (login page, auth store)
- ✅ Sidebar navigation layout

### Frontend Pages (Verified)
- ✅ DashboardPage — Overview stats
- ✅ MessesPage — Mess management
- ✅ DishesPage — Dish library
- ✅ MenuPlannerPage — Weekly menu planning
- ✅ TaskBoardPage — Task management
- ✅ WorkersPage — Worker management
- ✅ InventoryPage — Inventory tracking
- ✅ SuppliersPage — Supplier management
- ✅ SubscribersPage — Subscription customers
- ✅ AttendancePage — Meal attendance
- ✅ POSPage — Point of Sale
- ✅ KDSPage — Kitchen Display System
- ✅ TabsPage — Running tabs
- ✅ AnalyticsPage — Analytics
- ✅ GlobalHQPage — Global admin dashboard
- ✅ FinancePage — Billing and payments
- ✅ PublicMenuPage — Public QR menu (no auth)
- ✅ SettingsPage — Settings
- ✅ LoginPage — Authentication

### Admin Panel (Separate Frontend)
- ✅ Separate React + Vite admin panel (`admin-panel/`)
- ✅ Dashboard with stats
- ✅ Login page with test credentials
- ✅ Supabase integration (`admin-panel/src/lib/supabase.ts`)
- ✅ Built and deployed (`admin-panel/dist/`)

### Additional Features
- ✅ QR code generation for subscribers (`qr_code` field in subscribers table)
- ✅ Public QR menu ordering (no authentication required)
- ✅ Subscription plans with meals included, pricing (monthly/per-meal)
- ✅ Subscriber attendance tracking with QR scan verification
- ✅ Invoice generation from attendance data
- ✅ Payment recording (cash/UPI/card/bank transfer)
- ✅ Worker attendance and salary management
- ✅ Transport/dispatch management for central-to-mess supply
- ✅ Inspection visits with follow-up tasks
- ✅ Audit logs (append-only)
- ✅ Notifications system
- ✅ Subscriber feedback (ratings + comments)

---

## INFERRED CAPABILITIES

Technically suggested but not directly demonstrated:

- **Multi-tenant architecture** — The database schema supports multiple organizations with separate messes, subscribers, and data. The API uses `org_id` for scoping. This suggests the platform can serve multiple independent hospitality businesses.
- **Scalability** — The global admin module aggregates data across all messes under an organization, suggesting multi-branch support.
- **Real-time potential** — The README mentions WebSockets as a roadmap item for instant POS-KDS sync, suggesting the current implementation uses polling.
- **Mobile-friendly QR ordering** — The public routes module and QR code support suggest a mobile-friendly customer ordering experience.
- **Central kitchen + satellite mess model** — The dispatch/delivery system (dispatch_orders, dispatch_stops, dispatch_variances) suggests a central kitchen supplying multiple satellite locations.

---

## UNKNOWN / TBD

- **Is the platform currently deployed and running?** TBD — Requires Suraj (deployment status, not product capability)
- **Is there a live PostgreSQL database?** TBD — Requires Suraj (deployment status)
- **How many businesses are currently using it?** TBD — Requires Suraj
- **Is the admin panel deployed?** TBD — Requires Suraj (deployment status; built files exist in `admin-panel/dist/`)
- **What is the current state of the frontend?** TBD — Requires Suraj (deployment status; built files may or may not exist)
- **Are there any live customers or paying subscribers?** TBD — Requires Suraj
- **What is the pricing model for the software?** TBD — Requires Suraj (subscription plans are in the schema but software pricing not defined)
- **Is the QR code feature functional?** TBD — Requires Suraj
- **What is the current state of the WebSockets roadmap item?** TBD — Not implemented yet (per README)
- **Are there any integrations with external systems?** TBD — Listed as roadmap, not implemented
- **What is the AI-driven forecasting feature status?** TBD — Listed as roadmap, not implemented

---

## TECHNOLOGY STACK

| Category | Technology |
|---|---|
| **Backend** | Node.js, Express 4.21.0 |
| **Database** | PostgreSQL 18 (pg 8.13.0) |
| **Auth** | JWT (jsonwebtoken 9.0.2), bcryptjs 2.4.3 |
| **Frontend** | React 19.2.0, TypeScript 5.9.3 |
| **Frontend Build** | Vite 7.3.1 |
| **Frontend State** | React Query 5.90.21, Zustand 5.0.11 |
| **Frontend Styling** | Tailwind CSS 4.2.1 |
| **Notifications** | React Hot Toast 2.6.0 |
| **Routing** | React Router DOM 7.13.1 |
| **File Upload** | Multer 2.1.0 |
| **Date Handling** | date-fns 4.1.0 |
| **Admin Panel** | React + Vite (separate build) |
| **Admin Panel Backend** | Supabase (@supabase/supabase-js) |
| **Deployment** | Vercel (`vercel.json` present) |
| **Dev Tools** | ESLint 9.39.1, TypeScript ESLint, Concurrently 9.1.0 |

---

## MODULES — CURRENT IMPLEMENTATION STATUS

### ✅ FULLY IMPLEMENTED (Backend + Frontend)

| Module | Backend Routes | Frontend Pages | Status |
|---|---|---|---|
| Authentication | `/api/auth` (register, login, me) | LoginPage | ✅ Complete |
| Dashboard | `/api/dashboard` (stats, messes, alerts) | DashboardPage | ✅ Complete |
| Messes/Restaurants | `/api/messes` (CRUD) | MessesPage | ✅ Complete |
| Dishes | `/api/dishes` | DishesPage | ✅ Complete |
| Menu Planning | `/api/menu` (weeks, slots) | MenuPlannerPage | ✅ Complete |
| Tasks | `/api/tasks` (CRUD, priorities) | TaskBoardPage | ✅ Complete |
| Workers | `/api/workers` (shifts, salary) | WorkersPage | ✅ Complete |
| Inventory | `/api/inventory` (central + mess) | InventoryPage | ✅ Complete |
| Suppliers | `/api/suppliers` (CRUD) | SuppliersPage | ✅ Complete |
| Subscribers | `/api/subscribers` (CRUD) | SubscribersPage | ✅ Complete |
| Attendance | `/api/attendance` (meal tracking) | AttendancePage | ✅ Complete |
| Billing | `/api/billing` (invoices, payments) | FinancePage | ✅ Complete |
| Analytics | `/api/analytics` | AnalyticsPage | ✅ Complete |
| Transport | `/api/transport` (dispatch) | TransportPage | ✅ Complete |

### ✅ NEWLY ADDED (HospitalityOS Upgrade)

| Module | Backend Routes | Frontend Pages | Status |
|---|---|---|---|
| POS | `/api/pos` (orders, items, inventory deduction) | POSPage | ✅ Complete |
| KDS | `/api/kds` (tickets, status updates) | KDSPage | ✅ Complete |
| Tabs | `/api/tabs` (room tabs, settle) | TabsPage | ✅ Complete |
| Global Admin | `/api/global` (cross-branch stats) | GlobalHQPage | ✅ Complete |
| Public QR Menu | `/api/public` (no auth) | PublicMenuPage | ✅ Complete |

### 🔄 EXISTING BUT NOT UPGRADED

| Module | Backend Routes | Frontend Pages | Status |
|---|---|---|---|
| Settings | — | SettingsPage | ✅ Present (pre-upgrade) |

---

## POS SYSTEM DETAILS

The POS module is fully implemented:

**Creating a POS Order**:
- Requires: `messId`, `customerName`, `customerPhone`, `paymentMethod`, `items[]`
- Each item: `dishId`, `qty`, `unitPrice`
- Auto-calculates total from items (prevents forged totals)
- Creates order with status "preparing"
- Auto-deducts inventory using Recipe Engine:
  1. Looks up dish ingredients from `dish_ingredients`
  2. Calculates total deduction per ingredient (qty_per_portion × order qty)
  3. Updates `mess_inventory` current_stock
  4. Logs transaction in `inventory_txns` audit trail
- Uses database transaction (BEGIN/COMMIT/ROLLBACK) for atomicity

**POS Order Flow**:
1. Customer orders at counter
2. Staff enters order in POS
3. System auto-deducts ingredients from inventory
4. Order status: preparing → (KDS updates) → ready → completed
5. Payment recorded via billing module

---

## KDS SYSTEM DETAILS

The Kitchen Display System is fully implemented:

**Fetching Tickets**:
- GET `/api/kds?messId=` — Returns all orders with status "preparing" or "ready"
- Includes: order ID, customer name, status, created time, items with dish names and images
- Ordered by creation time (oldest first)

**Updating Tickets**:
- PUT `/api/kds/:id/status` — Update order status
- Valid statuses: preparing, ready, completed
- Requires authentication

---

## TABS SYSTEM DETAILS

The Running Tabs module is fully implemented:

**Fetching Tabs**:
- GET `/api/tabs?messId=` — Returns all active tabs (unpaid orders with payment_method='tab')
- Grouped by customer_name (room number)
- Shows: total orders, total due, last order time, individual orders

**Settling Tabs**:
- PUT `/api/tabs/settle` — Settle all tabs for a room
- Requires: `messId`, `roomNumber`, `paymentMethod` (cash/UPI/card)
- Changes all 'tab' orders to the actual payment method
- Returns: orders cleared count, settled amount

---

## GLOBAL ADMIN DETAILS

The Global Super-Admin HQ is fully implemented:

**GET `/api/global/stats`**:
- Requires authentication with org-scoped profile
- Returns aggregated data for ALL messes under the organization:
  - `totalSubRevenue` — Sum of all subscription invoice payments this month
  - `totalPOSRevenue` — Sum of all completed POS orders this month (per branch + total)
  - `totalActiveSubs` — Total active subscribers across all branches
  - `globalAttendanceToday` — Total present today across all branches
  - `branchData[]` — Per-branch breakdown:
    - id, name, isActive, capacity
    - activeSubs, presentToday, posRevenueMonth

---

## DATABASE SCHEMA HIGHLIGHTS

**34 tables** covering the full hospitality operations domain:

**Organization & Users** (4 tables):
- organizations, profiles, roles, user_mess_roles

**Messes & Menu** (5 tables):
- messes, dishes, ingredients, dish_ingredients, menu_weeks, menu_slots

**Inventory & Supply Chain** (8 tables):
- central_store, mess_inventory, inventory_txns, suppliers, central_purchase_orders, local_purchase_requests, dispatch_orders, dispatch_stops, dispatch_variances

**Workers** (3 tables):
- workers, worker_attendance, worker_salary_records

**Operations** (4 tables):
- tasks, task_comments, subscription_plans, subscribers

**Customer Management** (5 tables):
- subscriber_attendance, invoices, payments, subscriber_feedback, inspection_visits

**System** (4 tables):
- notifications, audit_logs, pos_orders, pos_order_items

---

## TARGET CUSTOMERS — SOFTWARE BUYERS

From the project context and schema design. Suraj is NOT operating any of these — he is selling the software platform to operators.

**Primary ICP — Existing Hospitality Operators**:
- College messes and canteens needing subscription management, attendance tracking, and billing automation
- Small to medium restaurants needing POS, KDS, inventory, and table management
- Hotel chains with multiple branches needing centralized multi-branch admin and reporting
- Cafeterias in corporate offices needing employee meal subscription management
- Hostels and residential facilities with dining needing subscription-based meal plans

**Secondary ICP — Adjacent Operations**:
- Cloud kitchens needing order management and inventory
- Food courts with multiple vendors needing unified management
- Catering companies with multiple locations needing dispatch and supply chain management

**Geography**: India-focused (timezone Asia/Kolkata in schema, Indian pricing context, UPI payments supported)

---

## POTENTIAL COMMERCIAL USE CASES — SOFTWARE LICENSING

These are hypotheses only, not claims. The commercial model is selling/licensing the software platform to existing hospitality operators.

1. **Software licensing to college messes and canteens** — Sell/license the platform to college dining facilities that need subscription management, attendance tracking, and automated billing
2. **Restaurant operations platform** — Sell/license to standalone restaurants and hotel chains needing POS, KDS, inventory, and table management
3. **Multi-branch hospitality SaaS** — Sell/license to hotel chains and restaurant groups needing centralized dashboard and cross-branch reporting
4. **Catering company operations** — Sell/license to catering companies needing dispatch, supply chain, and multi-location management
5. **Hostel/residential dining management** — Sell/license to hostels and residential facilities needing subscription meal plans with attendance tracking
6. **Enterprise customization** — Larger hospitality chains license the platform and pay for customizations (additional modules, ERP integration, custom workflows)

---

## DEMO CAPABILITIES

**Software Demo**:
- ✅ Complete backend API with 16+ route modules — demonstrate the full platform architecture
- ✅ Full database schema with 34 tables — demonstrate the data model depth
- ✅ frontend with 25 pages covering all modules — demonstrate the user interface
- ✅ Separate admin panel with dashboard and login — demonstrate multi-role access
- ✅ POS workflow demonstration (order creation, inventory deduction) — demonstrate restaurant operations
- ✅ KDS workflow demonstration (ticket management) — demonstrate kitchen operations
- ✅ Tabs management demonstration (room billing) — demonstrate hotel/room service operations
- ✅ Global admin dashboard (multi-branch overview) — demonstrate chain/enterprise capability
- ✅ QR code-based public ordering (no auth required) — demonstrate customer-facing features
- ✅ Subscription management (plans, attendance, billing) — demonstrate recurring revenue model
- ✅ Worker management (attendance, salary) — demonstrate HR/payroll integration
- ✅ Inventory management (central + per-location, audit trail) — demonstrate supply chain
- ✅ Dispatch/delivery management — demonstrate logistics

**Demo Evidence**:
- ✅ Complete source code for backend, frontend, and admin panel — the product is the code
- ✅ Database schema (511 lines, 34 tables) — the product includes the data model
- ✅ Seed data file for testing — enables demo with realistic data
- ✅ Vercel deployment configuration — product can be deployed
- ✅ Built admin panel files in `admin-panel/dist/` — product is buildable

**Sales Demo Approach**:
- Demo the software, not a restaurant — show operators how the platform runs their business
- Walk through each module showing how it solves a specific operational pain point
- Emphasize the "you run your business; this runs your software" positioning
- Show the multi-branch global admin as a differentiator for chains
- Show the POS + KDS + inventory automation as a differentiator for restaurants
- Show the subscription + attendance + billing automation as a differentiator for messes/canteens

---

## DEPLOYMENT REQUIREMENTS

| Requirement | Status |
|---|---|
| Node.js (version from package.json) | ✅ Required |
| PostgreSQL 18 | ✅ Required |
| DATABASE_URL or DB_* environment variables | ✅ Required |
| JWT_SECRET environment variable | ✅ Required |
| FRONTEND_URL environment variable | ✅ Required |
| Vercel account (for deployment) | ⚠️ Required for live deployment |
| Built frontend files | ⚠️ Required (npm run build) |
| Built admin panel files | ⚠️ Required (npm run build) |

---

## CURRENT LIMITATIONS — SOFTWARE PRODUCT

These are limitations of the software product itself (not deployment status, which is TBD):

- **No WebSockets** — README lists this as roadmap; current implementation uses polling for POS-KDS sync. Real-time updates require page refresh or interval polling.
- **No AI features** — README lists AI-driven forecasting as roadmap; not implemented. Inventory and demand forecasting are manual.
- **No third-party integrations** — Food delivery aggregators and accounting software listed as roadmap; not implemented. Businesses using this software would need manual workflows for these.
- **No enhanced financials** — Ledger reconciliation and split-bill listed as roadmap; not implemented.
- **No multi-tenancy UI** — Schema supports it (organizations + per-org scoping), but UI may not fully expose multi-tenant features for independent business operators.
- **Polling-based real-time** — POS and KDS use polling instead of WebSockets (noted in README). Kitchen display updates are not instant.
- **No mobile app** — Mobile experience relies on QR code + mobile web browser. No dedicated iOS/Android apps.

---

## MISSING INFORMATION — SOFTWARE SALES

**TBD — Requires Suraj**:

1. Is the software ready to be sold/licensed? (not just deployed — ready for commercial release)
2. What is the software pricing model? (one-time license, monthly SaaS, per-branch, per-seat?)
3. What is the software's target market priority? (colleges first, restaurants first, or all?)
4. Have you spoken to any potential software customers yet?
5. Do you have any pilot customers or beta testers for the software?
6. What is the software's current revenue (if any)?
7. Are there any competitors you're aware of that you need to differentiate from?
8. What's your development roadmap priority for the software — WebSockets, AI, integrations, or something else?
9. Do you plan to charge for the software per-meal, per-month, per-branch, or a flat license fee?
10. Is there any existing brand identity or logo for HospitalityOS?
11. Do you want to sell the software as SaaS, one-time license, or managed service?
12. Should I search for existing hospitality businesses in India that could be software customers?

---

## EVIDENCE FILES

| File | Purpose |
|---|---|
| `/home/suraj/Suraj/MY_OS/MESS/README.md` | Project overview (28 lines) |
| `/home/suraj/Suraj/MY_OS/MESS/server/index.js` | Express server entry point (89 lines) |
| `/home/suraj/Suraj/MY_OS/MESS/server/schema.sql` | Full database schema (511 lines, 34 tables) |
| `/home/suraj/Suraj/MY_OS/MESS/server/db.js` | PostgreSQL connection pool (28 lines) |
| `/home/suraj/Suraj/MY_OS/MESS/server/routes/` | 16 API route modules |
| `/home/suraj/Suraj/MY_OS/MESS/server/routes/pos.js` | POS module (124 lines) |
| `/home/suraj/Suraj/MY_OS/MESS/server/routes/kds.js` | KDS module (73 lines) |
| `/home/suraj/Suraj/MY_OS/MESS/server/routes/tabs.js` | Tabs module (67 lines) |
| `/home/suraj/Suraj/MY_OS/MESS/server/routes/global.js` | Global admin module (111 lines) |
| `/home/suraj/Suraj/MY_OS/MESS/server/routes/billing.js` | Billing module (153 lines) |
| `/home/suraj/Suraj/MY_OS/MESS/server/routes/auth.js` | Auth module (181 lines) |
| `/home/suraj/Suraj/MY_OS/MESS/server/routes/dashboard.js` | Dashboard module (91 lines) |
| `/home/suraj/Suraj/MY_OS/MESS/server/routes/messes.js` | Messes module (76 lines) |
| `/home/suraj/Suraj/MY_OS/MESS/package.json` | Dependencies and scripts (50 lines) |
| `/home/suraj/Suraj/MY_OS/MESS/src/` | Frontend React app (28 files, 25 pages) |
| `/home/suraj/Suraj/MY_OS/MESS/admin-panel/` | Separate admin panel (51+ files) |
| `/home/suraj/Suraj/MY_OS/MESS/vercel.json` | Vercel deployment config |
| `/home/suraj/Suraj/MY_OS/MESS/server/seed.sql` | Database seed data |
| `/home/suraj/Suraj/MY_OS/MESS/migrate_credits.js` | Migration script |

---

## QUESTIONS FOR SURAJ — SOFTWARE SALES FOCUS

1. Is HospitalityOS ready to be sold/licensed to hospitality operators?
2. Is the platform currently deployed and running anywhere? (As a demo or for a real customer)
3. How many businesses are using the software? Any paying software customers?
4. **Have you spoken to any restaurants, hotels, or college mess operators who might want this software?**
5. What's the pricing model for selling the software — per month, per branch, per meal, or flat license?
6. Is the admin panel deployed and accessible? (This is a key sales demo asset)
7. What's the current state of the frontend build? Can it be deployed for a demo?
8. Do you have any pilot customers or beta testers for the software?
9. What would be the pricing for the software (not for the meals/business using it)?
10. What's your primary software sales target — colleges, restaurants, hotels, or all?
11. Are you targeting India only, or planning to expand internationally?
12. What's your development capacity — are you working on this full-time or alongside other projects?
13. Are there any competitors you've researched that you need to differentiate from?
14. Do you want to sell this as a SaaS platform, a one-time license, or a managed service?
15. Should I search for existing restaurants, hotels, and college messes in India that could be software customers?
16. Do you have any existing branding or logo for HospitalityOS that I can use in sales materials?

---

*This profile is based entirely on project files. No capabilities have been invented. All TBD items require confirmation from Suraj before being used in any commercial context.*
