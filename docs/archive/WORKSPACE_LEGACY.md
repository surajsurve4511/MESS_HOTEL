# 🍽️ MessMaster Pro — HospitalityOS

> **The Complete Operating System for Mess, Canteen & Hospitality Businesses**

New: open the public AR dining demo with `npm run dev:ar` and visit `http://127.0.0.1:5175/experience`. It works without a database. Real dish AR previews can be configured in the Dish Library after applying migration 015. See [AR setup guide](../../docs/archive/AR_GUEST_EXPERIENCE.md) and [India buyer/pricing research](../../docs/archive/INDIA_HOSPITALITY_OPPORTUNITY.md).

MessMaster Pro (a.k.a. HospitalityOS) is a full-stack, enterprise-grade platform that digitizes and automates every aspect of running a mess, canteen, hostel kitchen, restaurant, or multi-branch food-service business — from daily menu planning and inventory tracking to POS, billing, subscriptions, workforce management, and global multi-branch oversight.

---

## 📋 Table of Contents

- [Project Overview](#-project-overview)
- [Tech Stack](#-tech-stack)
- [Features Implemented](#-features-implemented-what-we-built)
- [Database Architecture](#-database-architecture)
- [API Endpoints](#-api-endpoints)
- [Problems Solved](#-problems-solved)
- [Known Issues & Bugs](#-known-issues--bugs)
- [What Needs to Be Done](#-what-needs-to-be-done)
- [Production Website Roadmap](#-production-website-roadmap)
- [Getting Started](#-getting-started)
- [Environment Variables](#-environment-variables)
- [License](#-license)

---

## 🎯 Project Overview

| Attribute         | Detail                                                             |
| ----------------- | ------------------------------------------------------------------ |
| **Project Name**  | MessMaster Pro / HospitalityOS                                     |
| **Type**          | Full-Stack SaaS Platform                                           |
| **Target Users**  | Mess owners, hostel kitchens, canteens, restaurants, PG services    |
| **Stage**         | Core platform functional — Pre-production / Internal testing       |
| **Frontend**      | React 19 + TypeScript + Vite 7                                     |
| **Backend**       | Node.js + Express REST API                                         |
| **Database**      | PostgreSQL 18 (local) / Supabase (production)                      |
| **Deployment**    | Vercel-ready (frontend) + Standalone Node.js server (API)          |

---

## 🛠 Tech Stack

### Frontend
| Technology                | Purpose                            |
| ------------------------- | ---------------------------------- |
| **React 19**              | UI framework                       |
| **TypeScript**            | Type safety                        |
| **Vite 7**                | Build tool & dev server            |
| **Tailwind CSS 4**        | Utility-first styling              |
| **Zustand**               | Global state management            |
| **React Router v7**       | Client-side routing                |
| **TanStack React Query**  | Server state & data fetching       |
| **Lucide React**          | Icon system                        |
| **react-hot-toast**       | Notification toasts                |
| **date-fns**              | Date utilities                     |

### Backend
| Technology        | Purpose                                 |
| ----------------- | --------------------------------------- |
| **Node.js**       | Runtime                                 |
| **Express 4**     | REST API framework                      |
| **PostgreSQL**    | Relational database (via `pg` driver)   |
| **bcrypt.js**     | Password hashing (bcrypt 12 rounds)     |
| **jsonwebtoken**  | JWT authentication (7-day expiry)       |
| **multer**        | File upload handling                    |
| **dotenv**        | Environment config                      |
| **cors**          | Cross-origin resource sharing           |

### DevOps / Infra
| Technology        | Purpose                        |
| ----------------- | ------------------------------ |
| **Vercel**        | Frontend deployment            |
| **Supabase**      | Production PostgreSQL hosting  |
| **concurrently**  | Parallel dev server runner     |

---

## ✅ Features Implemented (What We Built)

### 1. 🔐 Authentication & Authorization
- [x] Email/password registration with bcrypt-hashed passwords
- [x] JWT-based login with 7-day token expiry
- [x] Demo account auto-provisioning (`admin@messmaster.com / admin123`)
- [x] Guest mode (read-only access without signing in)
- [x] Profile update (name, phone)
- [x] Password change with current-password verification
- [x] Account deletion with full data cascade (org owner → deletes entire org)
- [x] Demo account deletion protection
- [x] Token-based route protection middleware (`authenticateToken`)
- [x] Organization-scoped data isolation

### 2. 📊 Dashboard
- [x] Real-time greeting with user name
- [x] Live/upcoming meal time banner with auto-detection
- [x] Key stats cards: Total Subscribers, Today's Attendance, Inventory Alerts, Pending Tasks
- [x] Quick actions for common operations
- [x] Date/time display
- [x] Mess switcher integration

### 3. 🏢 Multi-Mess (Branch) Management
- [x] Create, edit, and manage multiple mess/branch locations
- [x] Per-mess capacity, address, timezone, and active status
- [x] Organization-level mess listing
- [x] Active mess context switcher in sidebar
- [x] Mess-scoped data filtering across all modules

### 4. 📅 Menu Planner (Weekly)
- [x] Drag & slot 7-day × 4-meal-type weekly menu grid
- [x] Assign dishes from the shared Dish Library to specific slots
- [x] Per-slot portion count and notes
- [x] Draft / Published workflow for menu weeks
- [x] Historical menu week navigation

### 5. 🍲 Dish Library
- [x] Full CRUD for dishes (name, category, veg/non-veg, prep time, cost)
- [x] Dish image upload via multer
- [x] Recipe engine: link ingredients to dishes with qty-per-portion ratios
- [x] Cost estimation per portion
- [x] Category and dietary filtering
- [x] Organization-wide dish sharing across messes

### 6. 🥕 Ingredient Management
- [x] Master ingredient catalog (name, unit, category: dry/fresh/dairy/spice)
- [x] Central vs. local ingredient classification
- [x] Linked to dishes via `dish_ingredients` junction table

### 7. 📦 Inventory Suite
- [x] **Central Store**: Organization-level bulk inventory with reorder thresholds
- [x] **Mess Inventory**: Per-mess local stock tracking
- [x] Stock in/out/waste/adjustment transactions
- [x] Reorder threshold alerts
- [x] Full audit trail via `inventory_txns` table
- [x] **Automated POS Deduction**: When a POS order is placed, the Recipe Engine auto-deducts ingredients from mess inventory based on dish recipes

### 8. 👥 Subscriber Management
- [x] Register subscribers to a specific mess
- [x] Subscription plans: monthly pricing, per-meal pricing, absence credit toggle
- [x] Meals included configuration (breakfast/lunch/snacks/dinner)
- [x] Subscriber lifecycle: active → paused → cancelled → expired
- [x] QR code field for subscriber identification
- [x] Balance credits tracking
- [x] Profile linking for subscriber identity

### 9. ✅ Attendance System
- [x] **Subscriber Attendance**: Per-meal check-in (present/absent/credit)
- [x] Cutoff time enforcement
- [x] Manual marking by authorized staff
- [x] QR/scan verification flag
- [x] Date-based attendance history
- [x] **Worker Attendance**: Daily attendance (present/absent/late/half_day)
- [x] Check-in/check-out timestamps

### 10. 👷 Workforce Management
- [x] Worker registration with profile linking
- [x] Role assignment per worker
- [x] Shift scheduling (start/end times)
- [x] Monthly salary configuration
- [x] Joining date and active/inactive status
- [x] **Salary Records**: Auto-calculated payable salary based on attendance
- [x] Days present / working days tracking
- [x] Payment recording with timestamp

### 11. 📋 Task Board (Kanban-style)
- [x] Create tasks with title, description, type, priority (low/normal/high/critical)
- [x] Status workflow: open → assigned → in_progress → done → overdue
- [x] Assign tasks to specific workers/profiles
- [x] Due date tracking
- [x] Task comments system
- [x] Linked tasks to menu slots, dispatches, and purchase requests
- [x] "My Tasks" page for individual task view

### 12. 🛒 Point of Sale (POS)
- [x] Walk-in customer order interface
- [x] Customer name and phone capture
- [x] Multi-item order builder (select dish, quantity, price)
- [x] Automatic total calculation with server-side verification
- [x] Payment method selection (cash/UPI/card)
- [x] **Recipe Engine Integration**: Automatic ingredient deduction from mess inventory on order
- [x] Audit trail for every inventory deduction
- [x] Today's orders listing

### 13. 🖥️ Kitchen Display System (KDS)
- [x] Real-time order ticket display for kitchen staff
- [x] Order status management (preparing → ready → completed)
- [x] Visual ticket queue

### 14. 🧾 Running Tabs
- [x] Room service and table-based tab tracking
- [x] Tab open/close workflow
- [x] Running total calculations

### 15. 💰 Finance & Billing
- [x] **Invoice Generation**: Auto-generated monthly invoices for subscribers
- [x] Slot counts, present/absent breakdown, credits applied
- [x] Invoice status: generated → sent → paid → overdue
- [x] **Payment Recording**: Amount, method, reference number
- [x] Finance overview page with summary statistics

### 16. 🚚 Transport & Dispatch
- [x] Dispatch order creation (central → mess)
- [x] Multi-stop delivery routing
- [x] Dispatch status tracking (pending → dispatched → delivered)
- [x] Dispatch variance recording (sent vs. received quantities)
- [x] Driver assignment

### 17. 🌐 Public QR Menu
- [x] Publicly accessible menu page at `/m/:messId` (no auth required)
- [x] Current week's published menu display
- [x] Real-time menu viewing for customers via QR codes
- [x] Public API route (no authentication needed)

### 18. 🏛️ Global Super-Admin HQ
- [x] Multi-branch revenue overview
- [x] Organization-wide analytics dashboard
- [x] Admin/Owner-only access gating in sidebar

### 19. 📈 Analytics
- [x] Revenue analytics and trend visualization
- [x] Attendance analytics
- [x] Inventory usage analytics
- [x] Multi-dimensional data queries

### 20. ⚙️ Settings
- [x] Profile management (edit name, phone)
- [x] Password change
- [x] Account deletion with confirmation
- [x] Organization/mess configuration

### 21. 🏗️ Infrastructure
- [x] Secure JWT middleware on all protected routes
- [x] Health check endpoint (`GET /api/health`)
- [x] PostgreSQL connection pooling with SSL support
- [x] DATABASE_URL and PG* env var flexibility
- [x] Static file serving for uploads
- [x] Vercel deployment configuration
- [x] Design system with CSS custom properties (warm orange + navy theme)
- [x] Responsive sidebar with collapse/expand
- [x] Mobile-responsive navigation

---

## 🗄 Database Architecture

**35 tables** across a comprehensive relational schema:

```
organizations ─── profiles ─── roles ─── user_mess_roles
      │                │
      ├── messes ──────┼── workers ── worker_attendance ── worker_salary_records
      │                │
      ├── dishes ──────┼── dish_ingredients ── ingredients
      │                │
      ├── menu_weeks ──┤── menu_slots
      │                │
      ├── subscription_plans ── subscribers ── subscriber_attendance
      │                                  │
      │                                  ├── invoices ── payments
      │                                  └── subscriber_feedback
      │
      ├── central_store ── inventory_txns
      ├── mess_inventory
      │
      ├── suppliers ── central_purchase_orders
      │             └── local_purchase_requests
      │
      ├── dispatch_orders ── dispatch_stops ── dispatch_variances
      │
      ├── pos_orders ── pos_order_items
      │
      ├── tasks ── task_comments
      ├── inspection_visits
      ├── notifications
      └── audit_logs
```

**Key design decisions:**
- UUID primary keys (via `uuid-ossp` extension)
- Cascading deletes for data integrity
- JSONB columns for flexible nested data (dishes in slots, permissions, etc.)
- Performance indexes on high-query columns
- Timestamptz for timezone-aware timestamps

---

## 🔌 API Endpoints

| Route Prefix        | Auth | Description                         |
| -------------------- | ---- | ----------------------------------- |
| `/api/auth`          | ❌   | Register, login, profile, password  |
| `/api/public`        | ❌   | QR menu (public-facing)             |
| `/api/dashboard`     | ✅   | Dashboard stats                     |
| `/api/messes`        | ✅   | Mess CRUD                           |
| `/api/dishes`        | ✅   | Dish library CRUD                   |
| `/api/ingredients`   | ✅   | Ingredient catalog                  |
| `/api/menu`          | ✅   | Menu week/slot management           |
| `/api/tasks`         | ✅   | Task board + comments               |
| `/api/workers`       | ✅   | Workforce management + salary       |
| `/api/upload`        | ✅   | Image uploads                       |
| `/api/inventory`     | ✅   | Central + mess inventory            |
| `/api/suppliers`     | ✅   | Supplier management                 |
| `/api/subscribers`   | ✅   | Subscriber CRUD + plans             |
| `/api/attendance`    | ✅   | Subscriber + worker attendance      |
| `/api/billing`       | ✅   | Invoices + payments                 |
| `/api/analytics`     | ✅   | Revenue, attendance, inventory      |
| `/api/pos`           | ✅   | Point of sale orders                |
| `/api/kds`           | ✅   | Kitchen display system              |
| `/api/tabs`          | ✅   | Running tabs                        |
| `/api/global`        | ✅   | Global HQ analytics                 |
| `/api/transport`     | ✅   | Dispatch & logistics                |

**Total: 21 API route modules**

---

## 🐛 Problems Solved

### 1. Database Connection Robustness
- **Problem**: PostgreSQL connection failing silently or with cryptic errors when env vars were misconfigured.
- **Solution**: Built a smart `createPoolConfig()` that gracefully falls back from `DATABASE_URL` → `PGPASSWORD` → `DB_PASSWORD`, with clear error messages and SSL auto-detection for production.

### 2. Demo Account Bootstrapping
- **Problem**: New deployments had no data — users couldn't log in to test the system.
- **Solution**: Auto-provisioning `ensureDemoAccount()` that lazily creates a demo org, profile, role, and sample messes on first login.

### 3. Automated Inventory Deduction (Recipe Engine)
- **Problem**: POS sales didn't affect inventory, leaving stock levels inaccurate and requiring manual tracking.
- **Solution**: The POS route implements a "Recipe Engine" — on every order, it looks up `dish_ingredients`, calculates total deduction (`qty_per_portion × order_qty`), updates `mess_inventory`, and logs every transaction in `inventory_txns` for a full audit trail.

### 4. Multi-Tenant Data Isolation
- **Problem**: Risk of data leaking between organizations.
- **Solution**: Every API query is scoped by `org_id` extracted from the JWT token. Messes, dishes, workers, and all child entities are filtered by organization.

### 5. Account Deletion with Data Cascade
- **Problem**: Deleting a user left orphaned data across 35 tables.
- **Solution**: Transactional deletion using `BEGIN/COMMIT/ROLLBACK`. If the user is an org owner, the entire organization is deleted (cascading to all messes, workers, subscribers, etc. via FK constraints). Demo account is protected from deletion.

### 6. Guest Access Without Authentication
- **Problem**: Users couldn't explore the app without creating an account.
- **Solution**: Implemented a `loginAsGuest()` flow in Zustand that provides read-only access to Dashboard, Messes, Menu, Dishes, and Analytics without any JWT token.

### 7. Secure Password Management
- **Problem**: Need for secure password storage and change flow.
- **Solution**: bcrypt with 12 salt rounds for hashing, server-side current-password verification before allowing changes, minimum 6-character enforcement.

### 8. Public QR Menu Access
- **Problem**: Customers needed to view the menu without logging in.
- **Solution**: Dedicated `/m/:messId` public route served by unauthenticated `/api/public` endpoints, enabling QR-code-scannable menus.

---

## ⚠️ Known Issues & Bugs

| #  | Issue                                                                                          | Priority |
| -- | ---------------------------------------------------------------------------------------------- | -------- |
| 1  | **Mess deletion missing**: No explicit "Delete Mess" button. Unchecking "Active for Business" hides the mess but doesn't actually delete it — this toggle should only mark active/inactive status, not be the delete mechanism. | High |
| 2  | **No WebSocket real-time sync**: POS ↔ KDS relies on polling, not instant updates.             | Medium |
| 3  | **No email verification**: Registration accepts any email without verification.                | Medium |
| 4  | **No password reset/forgot flow**: Users who forget passwords have no self-service recovery.   | High |
| 5  | **JWT secret is hardcoded fallback**: If `JWT_SECRET` env var is missing, falls back to a default secret — dangerous in production. | Critical |
| 6  | **No rate limiting**: API endpoints have no rate limiting (brute-force login risk).             | High |
| 7  | **File uploads not persisted on Vercel**: Multer stores files to disk, which is ephemeral on serverless deployment. | High |
| 8  | **No input sanitization/validation library**: Relying on ad-hoc validation instead of a schema validator like Zod or Joi. | Medium |
| 9  | **CORS origins hardcoded**: Only `localhost:5173/5174/5175` whitelisted.                       | Low |
| 10 | **No pagination**: List endpoints return all records (performance issue at scale).              | Medium |

---

## 🚀 What Needs to Be Done

### Phase 1: Production Hardening (Before Launch)
- [ ] **Environment security**: Strong JWT secrets, rotate credentials, remove demo fallbacks in production
- [ ] **Rate limiting**: Add `express-rate-limit` on auth endpoints
- [ ] **Input validation**: Integrate Zod/Joi for request body validation across all routes
- [ ] **Pagination**: Add cursor/offset pagination to all list endpoints
- [ ] **Error handling**: Centralized error handler middleware with structured error responses
- [ ] **Logging**: Structured logging (Winston/Pino) with request tracing
- [ ] **File storage**: Migrate from multer/disk to cloud storage (AWS S3, Cloudflare R2, or Supabase Storage)
- [ ] **Email service**: Integrate Resend/SendGrid for transactional emails (verification, password reset, invoices)
- [ ] **CORS configuration**: Dynamic origin whitelist from env vars
- [ ] **HTTPS enforcement**: Ensure all API traffic is encrypted

### Phase 2: Feature Completion
- [ ] **WebSocket integration**: Socket.io for real-time POS → KDS sync
- [ ] **Email verification**: OTP/link-based verification on registration
- [ ] **Password reset flow**: Forgot password → email link → reset form
- [ ] **Role-Based Access Control (RBAC)**: Enforce granular permissions (currently roles exist in DB but not enforced in middleware)
- [ ] **Notification system**: Push notifications for low stock, upcoming tasks, order alerts
- [ ] **QR code generation**: Auto-generate QR codes for subscribers and public menus
- [ ] **Export/Reports**: PDF invoice generation, CSV data exports
- [ ] **Multi-language support (i18n)**: Hindi, Marathi, and other regional languages
- [ ] **Mobile app**: React Native or Flutter app for staff on the floor
- [ ] **Delete mess**: Add proper delete button with confirmation dialog (separate from active/inactive toggle)

### Phase 3: Advanced Features
- [ ] **AI-powered forecasting**: Predict daily ingredient requirements based on historical attendance
- [ ] **Smart purchase orders**: Auto-generate purchase orders when inventory hits reorder threshold
- [ ] **Photo-based quality checks**: Inspection visits with image capture
- [ ] **Third-party integrations**: Swiggy, Zomato, accounting software (Tally, Zoho)
- [ ] **Split billing**: Allow subscribers to split bills among roommates
- [ ] **Payment gateway**: Razorpay/Stripe integration for online payments
- [ ] **Feedback analytics**: Sentiment analysis on subscriber feedback
- [ ] **Shift scheduling**: Advanced shift planner with drag-and-drop calendar

---

## 🌐 Production Website Roadmap

To turn this into a production-ready SaaS product like Google Workspace, Zoho, or Toast POS, the following marketing/product website needs to be built:

### Website Sections

#### 1. **Hero Section (Landing Page)**
- Bold tagline: "The OS That Runs Your Kitchen Business"
- Product screenshot/demo video
- Primary CTA: "Start Free Trial" / "Book a Demo"
- Social proof: customer logos, trust badges

#### 2. **Product Features Page**
- Interactive feature cards with screenshots for each module:
  - Dashboard & Analytics
  - Menu Planning
  - Inventory & Recipe Engine
  - POS & KDS
  - Subscriber Management
  - Workforce & Payroll
  - Multi-Branch Global HQ
  - Public QR Menus
- Animated transitions between feature sections

#### 3. **Pricing Page**
- Tiered plans (following industry patterns):
  - **Starter** (Free / ₹0): 1 mess, 50 subscribers, basic features
  - **Professional** (₹2,999/month): 3 messes, unlimited subscribers, POS, KDS, analytics
  - **Enterprise** (₹7,999/month): Unlimited messes, global HQ, API access, priority support
  - **Custom**: Contact sales for large chains
- Feature comparison matrix
- Annual discount toggle (save 20%)
- FAQ section below pricing

#### 4. **Demo / Book a Call**
- Calendly/Cal.com embedded scheduling
- Self-service interactive demo (sandbox environment)
- Contact form: name, business name, number of branches, email, phone

#### 5. **Use Cases / Solutions Page**
- Hostel mess management
- Corporate canteens
- Restaurant chains
- PG/hostel food services
- Cloud kitchens
- Catering businesses
- Community kitchens / NGO meal programs

#### 6. **Testimonials / Case Studies**
- Customer success stories
- Before/After metrics (time saved, waste reduced, revenue increased)
- Video testimonials

#### 7. **About / Team**
- Company mission and story
- Team profiles
- Company values

#### 8. **Blog / Resources**
- Industry articles (mess management tips, food cost optimization)
- Product updates and changelog
- How-to guides

#### 9. **Support / Help Center**
- Knowledge base / documentation
- FAQ
- Contact support form
- Live chat widget (Crisp / Intercom)

#### 10. **Legal**
- Privacy Policy
- Terms of Service
- Refund Policy
- Data Processing Agreement (DPA)

### Website Tech Recommendations
| Component       | Recommended Stack                    |
| --------------- | ------------------------------------ |
| Framework       | Next.js 15 (App Router, SSR/SSG)     |
| Styling         | Tailwind CSS 4 + Framer Motion       |
| CMS / Blog      | MDX or Sanity / Contentful           |
| Analytics       | PostHog / Google Analytics 4         |
| Payments        | Razorpay / Stripe Checkout           |
| Email           | **Supabase Auth** (built-in email verification, password reset, magic links — no Resend/SendGrid needed) |
| File Storage    | **Supabase Storage** (S3-compatible, CDN-backed — replaces Multer disk uploads) |
| Real-time       | **Supabase Realtime** (WebSocket sync for POS↔KDS — replaces Socket.io) |
| Hosting         | Vercel (frontend) + Railway (API)    |
| Database        | **Supabase PostgreSQL** (already set up) with **RLS policies** for multi-tenant security |
| Auth            | **Supabase Auth** (replaces custom JWT + bcrypt) |
| Scheduling      | Cal.com embed for demo bookings      |
| Live Chat       | Crisp / Intercom / Tawk.to           |

> **Note:** Since we're already on Supabase PostgreSQL, we should leverage the full Supabase platform (Auth, Storage, Realtime, RLS) instead of adding third-party services like Resend, Socket.io, or NextAuth.

---

## 🏁 Getting Started

### Prerequisites
- Node.js 20+
- PostgreSQL 16+ (local) or Supabase account (cloud)
- npm / pnpm

### Installation
```bash
# Clone the repository
git clone <repo-url>
cd messmaster

# Install dependencies
npm install

# Set up environment variables
cp .env.example .env
# Edit .env with your database credentials

# Initialize the database
npm run db:schema    # Creates all 35 tables
npm run db:seed      # Seeds sample data

# Start development servers
npm run dev:full     # Runs both frontend (Vite) and backend (Express) concurrently
```

### Development URLs
| Service      | URL                          |
| ------------ | ---------------------------- |
| Frontend     | http://localhost:5173        |
| API Server   | http://localhost:3001        |
| Health Check | http://localhost:3001/api/health |

### Demo Login
| Field    | Value                    |
| -------- | ------------------------ |
| Email    | `admin@messmaster.com`   |
| Password | `admin123`               |

---

## 🔐 Environment Variables

```env
# Database (pick ONE)
DATABASE_URL=    # Configure the private database connection through the environment
# OR individual variables:
PGHOST=localhost
PGPORT=5432
PGUSER=postgres
PGDATABASE=messmaster
PGPASSWORD=your_password

# Auth
JWT_SECRET=your-strong-random-secret-here

# Server
PORT=3001
FRONTEND_URL=http://localhost:5173

# Frontend
VITE_API_URL=http://localhost:3001/api
```

---

## 📊 Project Statistics

| Metric            | Count   |
| ----------------- | ------- |
| Frontend Pages    | 21      |
| API Route Modules | 21      |
| Database Tables   | 35      |
| TypeScript Types  | 18+     |
| CSS Design Tokens | 60+     |
| Total Source Files | 50+     |

---

## 📄 License

Proprietary — All rights reserved. © 2026 MessMaster Pro.

---

<p align="center">
  <strong>MessMaster Pro</strong> — Built with ❤️ for the hospitality industry.
</p>
