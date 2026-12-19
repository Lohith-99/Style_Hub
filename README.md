# StyleHub — Smart Clothing Store Management & Customer Experience Platform

StyleHub is a full-stack retail operations and in-store customer experience platform built for a physical boutique.

> **Core Retail Model (Non-E-Commerce):** Customers discover live inventory online, scan in-store QR codes, build **Trial Lists** to reserve fitting rooms, manage loyalty memberships, and engage on WhatsApp. **All billing, physical Cash/UPI/Card/Split payments, and returns occur physically at the store counter via POS.**

---

## Project Structure

```text
Stylehub/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma          # PostgreSQL normalized schema (40 models)
│   │   ├── migrations/            # Production SQL migrations + CHECK constraints
│   │   └── seed.js                # Demo tiers, products, accounts, sales & chats
│   ├── scripts/
│   │   └── start-local-pg.js      # Embedded PostgreSQL helper for local dev
│   ├── src/
│   │   ├── config/                # env.js, prisma.js
│   │   ├── middleware/            # auth RBAC, Zod validate, rate limit, errors
│   │   ├── modules/               # auth, users, employees, customers, products,
│   │   │                          # categories, brands, inventory, offers, sales,
│   │   │                          # loyalty, trials, feedback, whatsapp, ai,
│   │   │                          # analytics, settings
│   │   ├── routes/v1.js           # /api/v1 router
│   │   ├── services/              # BullMQ/fallback queues, Cloudinary/local, QR
│   │   ├── sockets/index.js       # Socket.IO real-time trial & inbox engine
│   │   ├── app.js                 # Express app + health checks + CORS
│   │   └── server.js              # HTTP + Socket.IO entrypoint
│   ├── tests/                     # Unit & PostgreSQL API integration tests
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/            # UI primitives, CustomerLayout, DashboardLayout
│   │   ├── context/               # AuthContext, ToastContext, TrialContext
│   │   ├── pages/
│   │   │   ├── auth/              # Login, Register
│   │   │   ├── customer/          # Home, Catalog, ProductDetail, TrialList,
│   │   │   │                      # StoreVisit QR, Loyalty, Profile
│   │   │   ├── admin/             # Overview, Products, Inventory, Loyalty,
│   │   │   │                      # Customers, Employees, Offers & Audit, Settings
│   │   │   ├── pos/               # Physical POS Counter Billing & Returns
│   │   │   ├── staff/             # Real-time Trial Room Desk
│   │   │   └── whatsapp/          # WhatsApp Overview, Inbox, AI Config, Campaigns
│   │   ├── routes/ProtectedRoute.jsx
│   │   ├── services/              # Axios JWT refresh interceptor & Socket.IO client
│   │   └── utils/format.js
│   ├── vercel.json                # Vercel SPA routing & security headers
│   ├── .env.example
│   └── package.json
├── docker-compose.yml             # Optional local PostgreSQL 16 & Redis 7
├── render.yaml                    # Render Web Service deployment blueprint
├── DEPLOYMENT.md                  # Exact Vercel + Render + Neon deployment steps
└── .env.example
```

---

## Local Development Setup

### 1. Start PostgreSQL
Either start via Docker (`docker compose up -d`) **or** use the included zero-install local PostgreSQL helper:
```bash
npm run db:local --prefix backend
```

### 2. Configure Environment & Migrate Database
```bash
# In backend/
cp .env.example .env
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
```

### 3. Start Backend & Frontend
```bash
# From repository root:
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000/api/v1`
- Health Check: `http://localhost:5000/health`

### 4. Development Demo Accounts (Seed Data Only)
> **Change all passwords immediately in production.**

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin / Owner** | `admin@stylehub.store` | `Admin@123456` |
| **Staff / Cashier** | `staff@stylehub.store` | `Staff@123456` |
| **Customer (Gold)** | `customer@stylehub.store` | `Customer@123456` |
| **Customer (Platinum)** | `priya@stylehub.store` | `Customer@123456` |

---

## Running Tests & Production Build

```bash
# Backend unit & PostgreSQL integration tests
npm test --prefix backend
npm run test:integration --prefix backend

# Frontend production bundle
npm run build --prefix frontend
```

For full cloud deployment on **Vercel + Render + Neon**, see [DEPLOYMENT.md](./DEPLOYMENT.md).
