# FPM — Backend API

Express.js + Mongoose + MongoDB Atlas backend for **FlexPrint Manager**.

## Setup
```bash
npm install
cp .env.example .env   # add MONGODB_URI, JWT secrets & CORS_ORIGIN
npm run seed           # idempotent seed (defaults to v1 Simple Mode)
npm run dev            # http://localhost:5000
```

## Scripts
- `npm start` — Start production server (`node src/server.js`)
- `npm run dev` — Start dev server with nodemon
- `npm run seed` — Seed permissions, roles, defaults & sample accounts
- `npm test` — Run Jest tests against Atlas `flexprint_test` (or `MONGODB_TEST_URI`)

## Key Endpoints
- Health: `GET /api/v1/health`
- Auth: `POST /api/v1/auth/login`, `/refresh`, `/logout`, `GET /me`
- Feature Flags & Field Builder: `GET/PATCH /api/settings/modules`, `GET/PATCH /api/settings/order-fields`
- Simple Orders & Dues: `GET/POST /api/orders`, `GET/PATCH/DELETE /api/orders/:id`, `POST /api/orders/:id/collect`
- Payments & Daily Control: `GET/POST /api/payments`, `PATCH /api/payments/:id`, `POST /api/payments/:id/void`
- Customers: `GET/POST /api/customers`, `PATCH/DELETE /api/customers/:id`
- Activity Logs: `GET/DELETE /api/activity-logs`
- v2/v3 Modules (gated by `module_config`): `/rolls`, `/leftovers`, `/machines`, `/roles`, `/material-types`, `/quality-categories`, `/pricing-rules`, `/suppliers`, `/expenses`, `/reports/*`, `/exports/:entity`

## Render Deployment
- **Root Directory:** `backend`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/v1/health`
- **Required Env Vars:** `NODE_ENV=production`, `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGIN`
