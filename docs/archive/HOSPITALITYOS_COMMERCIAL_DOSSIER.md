# HospitalityOS — Commercial Product Dossier

## 1. Product Identity
- **Product Name**: HospitalityOS
- **Short Name**: HOS
- **One-line description**: A comprehensive, scalable operating system for multi-branch hospitality businesses.
- **Product status**: Production-ready
- **Brand/Logo/Domain**: TBD
- **Ownership**: Suraj's personal software project.
- **Restriction**: Must NOT be associated with MCAD Solutions.

## 2. Executive Summary
HospitalityOS is an all-in-one software platform for hospitality businesses. Suraj sells this software to existing operators on a "sell once and install" basis, providing them with the source code and complete local ownership. This eliminates recurring SaaS fees for the buyer and eliminates ongoing support obligations for Suraj.

## 3. What HospitalityOS Does
It tracks inventory across multiple locations, manages kitchen workflows via a Kitchen Display System (KDS), serves customers through a Point of Sale (POS) and public QR menus, handles running tabs for room service, and oversees global operations via a centralized HQ dashboard.

## 4. Verified Capabilities
- Smart Point of Sale (POS) with auto-inventory deduction.
- Kitchen Display System (KDS) for real-time ticket tracking.
- Running Tabs Management (for table/room service).
- Global Super-Admin HQ (multi-branch overview).
- Public QR Menus (no-auth ordering).
- Full REST API Backend (Node.js/Express) and Relational Database (PostgreSQL).

## 5. Planned Capabilities
- WebSockets for instant real-time sync (currently polling).
- AI-Driven Forecasting for inventory.
- Advanced Multi-Tenancy (Granular RBAC).
- Third-Party Integrations (Aggregators, Accounting).

## 6. Known Limitations
- POS/KDS relies on polling rather than WebSockets.
- No programmatic payment gateways (e.g., Razorpay/Stripe) are currently integrated; payments are logged manually.
- No automated SMS or email integrations built-in.

## 7. Ideal Customer Profile
- **Primary Targets**: Multi-location hospitality businesses, restaurants, cloud kitchens, hotels, and university food services.
- **Scale**: Any scale of business.
- **Geography**: Global ("Any where").
- **Exclusions**: Individuals looking to start a business from scratch (must be an existing operator).

## 8. Buyer Personas
- Business Owners
- Operations Directors
- General Managers

## 9. Customer Problems
- Fragmented systems causing manual tracking errors.
- Kitchen communication delays (lost paper tickets).
- Lack of centralized oversight for multi-branch operations.
- High monthly SaaS fees for existing commercial alternatives.

## 10. Use Cases
- **College Messes**: Managing student subscriptions, meal attendance, and automated billing.
- **Restaurants**: Walk-in POS, KDS integration, and inventory auto-depletion.
- **Hotels**: Room service tracking via Running Tabs and multi-branch revenue tracking.

## 11. Features

- **Feature**: Point of Sale (POS)
  - **Status**: VERIFIED
  - **Customer value**: Fast checkout with automated inventory deduction based on recipes.
  - **Evidence**: `/server/routes/pos.js`
  - **Limitations**: Manual payment entry only.

- **Feature**: Kitchen Display System (KDS)
  - **Status**: VERIFIED
  - **Customer value**: Paperless kitchen, real-time order tracking.
  - **Evidence**: `/server/routes/kds.js`
  - **Limitations**: Syncs via polling.

- **Feature**: Global HQ Dashboard
  - **Status**: VERIFIED
  - **Customer value**: Unified reporting across all branches.
  - **Evidence**: `/server/routes/global.js`
  - **Limitations**: None apparent.

- **Feature**: Running Tabs
  - **Status**: VERIFIED
  - **Customer value**: Seamless tracking of unpaid orders for rooms/tables.
  - **Evidence**: `/server/routes/tabs.js`
  - **Limitations**: None apparent.

## 12. Technical Architecture
- **Frontend**: React + TypeScript + Vite.
- **Backend**: Node.js / Express REST APIs.
- **Database**: PostgreSQL (34 tables).
- **State Management**: Zustand, React Query.

## 13. Deployment
- **Model**: Local deployment on the customer's machine.
- (Vercel + Supabase + GitLab infrastructure is supported if cloud is required).

## 14. Integrations
- **Payment Gateways**: REQUIRES DEVELOPMENT (Currently manual).
- **SMS/WhatsApp**: REQUIRES DEVELOPMENT.

## 15. Demo
- **URL**: `https://mess-green.vercel.app`
- **Access**: Guest login available on the website.
- **Live Demo**: Full working live demos via meeting REQUIRE Suraj.

## 16. Commercial Model
- **Model**: One-time sale of source code.
- **Installation**: Suraj installs it once on the client's machine.
- **Philosophy**: "Sell once and be free" (Zero mandatory ongoing involvement).

## 17. Pricing
- **Estimated Price**: ₹10,000 to ₹40,000 INR (Targeting price-sensitive Indian audience, budget < 50k).
- **Final Price**: TBD — Suraj approval required.
- **Add-ons**: Extra charges apply for requested training or custom documentation.

## 18. Licensing
- Customer receives the source code.
- Customer CAN white-label it.
- Customer CANNOT resell it.
- Customer CANNOT modify it (unless negotiated).

## 19. IP / Ownership
- 100% owned by Suraj.
- Entirely custom built (no copied code).
- Not registered under any corporate entity.

## 20. Third-Party Dependencies
- Standard open-source NPM packages (React, Express, PostgreSQL, Tailwind).
- No commercial dependencies requiring massive scale constraints.

## 21. Competitive Landscape
- **Competitors**: UNKNOWN — Hermes may research later.
- **Alternatives**: Traditional SaaS POS systems or pen-and-paper.

## 22. Differentiation
- Completely custom-owned local deployment.
- No recurring SaaS fees.
- Deep integration between subscription billing, POS, KDS, and Inventory.

## 23. Sales Messaging
"Own your hospitality software outright. Pay once, run it locally, and completely eliminate monthly subscription fees while managing all your branches from a unified system."

## 24. Common Objections
- "Who will support the system if it breaks?"
- "What if we want payment gateways?"

## 25. Objection Responses
- "The software is thoroughly tested and runs locally on your hardware. If you require ongoing maintenance, we offer paid support/training packages, otherwise, you have complete ownership."
- "Payment gateways can be integrated via custom development for an additional fee."

## 26. Implementation
Suraj handles a one-time local installation on the client's machine.

## 27. Support & Maintenance
- **Default**: No ongoing support. Client assumes responsibility after installation.
- **Paid**: Training and extra documentation available for a fee.

## 28. Customer Responsibilities
- Handling backups, system updates, monitoring, hosting (if they choose cloud), and purchasing their own domain.

## 29. Hermes Sales Rules

### MAY CLAIM
- System capabilities explicitly verified in the codebase (POS, KDS, Admin, Tabs).
- One-time pricing model with local deployment.

### MUST VERIFY
- Client's hardware/environment readiness for local setup.

### MUST ASK SURAJ
- First outreach, sending messages, scheduling meetings, proposals, exact pricing, discounts, technical commitments, delivery commitments.

### MUST NEVER CLAIM
- Free ongoing support, false ROI, third-party integrations (until built), being a market leader, or offering resale rights.

## 30. Sales Approval Rules
Suraj must explicitly approve ALL initial messaging, pricing, and final agreements. Hermes operates strictly in a research and drafting capacity until authorized.

## 31. Evidence Files
- `/home/suraj/Suraj/MY_OS/MESS/README.md`
- `/home/suraj/Suraj/MY_OS/MESS/PROJECT_SALES_PROFILE.md`
- `/home/suraj/Suraj/MY_OS/MESS/server/schema.sql`
- `/home/suraj/Suraj/MY_OS/MESS/package.json`
- `/home/suraj/Suraj/MY_OS/MESS/server/routes/*`

## 32. Unknown / TBD
- Finalized set pricing structure.
- Competitor analysis and market comparison.
- Brand assets (Logo, Domain).

## 33. Legal/IP Review Items
- A formal software license agreement must be drafted to explicitly prohibit customers from reselling the source code provided to them.

## 34. Change History
- **2026-09-24**: Dossier created by Antigravity based on source code analysis and Suraj's commercial directives.
