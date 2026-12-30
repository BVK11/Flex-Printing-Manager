# FPM — FlexPrint Manager

Simple, fast MERN web app for managing a flex printing shop — built with **React + Vite + Tailwind CSS** (frontend), **Node.js + Express.js** (backend), and **MongoDB Atlas** (database).

By default, the app starts in **v1 Simple Mode** (easy 1-screen **New Order / Billing**, **Multiple Banners toggle**, **White/Black Roll** selection, **Pending Balances / Dues**, **Daily Cash/UPI/Bank Collection**, and **Top-to-Bottom / Bottom-to-Top sorting**). Advanced v2/v3 modules (Flex Rolls, Leftover Bits, Machines, Roles Matrix, Material Pricing, Suppliers/Expenses, Full Reports) can be toggled ON/OFF anytime by Admin under **Modules & Features** without losing any data.

---

## Project Structure

```text
Flex management/
  backend/        # Express + Mongoose API (deploy to Render)
  frontend/       # React + Vite + Tailwind UI (deploy to Vercel)
  render.yaml     # Optional Render blueprint for the backend
  FlexPrint_Manager_Complete_PRD.md
```

---

## Default Login Accounts (after running `npm run seed`)

| Role | Email | Password |
|---|---|---|
| **Admin** | `admin@flexprint.local` | `Admin@123` |
| **Manager** | `manager@flexprint.local` | `Manager@123` |
| **Employee** | `employee@flexprint.local` | `Employee@123` |

*(Change passwords immediately after first production login.)*

---

## Run Locally

### 1. Backend
```bash
cd backend
npm install
cp .env.example .env      # paste your MongoDB Atlas URI
npm run seed              # seeds roles, permissions, default v1 modules & accounts
npm run dev               # http://localhost:5000/api/v1
```

### 2. Frontend
```bash
cd frontend
npm install
cp .env.example .env      # defaults to /api/v1 (proxied to localhost:5000)
npm run dev               # http://localhost:5173
```

---

## Deploy: MongoDB Atlas + Render (Backend) + Vercel (Frontend)

Yes — **Vercel (frontend) + Render (backend) + MongoDB Atlas** is a great, clean setup.

### Step 1: MongoDB Atlas
1. In Atlas → **Network Access**, allow connections (`0.0.0.0/0` for Render free/dynamic IPs, or your Render outbound IPs).
2. In Atlas → **Connect → Drivers**, copy your connection string and include a database name (e.g. `flexprint_manager`) before the `?`.
3. Never commit `backend/.env` to Git.

### Step 2: Deploy Backend on Render
1. Push this repo to GitHub.
2. In [Render](https://render.com) → **New → Web Service** (or connect repo with `render.yaml`).
3. Configure:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/v1/health`
4. Add **Environment Variables**:
   - `NODE_ENV` = `production`
   - `MONGODB_URI` = your MongoDB Atlas connection string
   - `JWT_ACCESS_SECRET` = strong random 32+ char string
   - `JWT_REFRESH_SECRET` = another strong random 32+ char string
   - `CORS_ORIGIN` = your Vercel URL (update after Step 3, e.g. `https://fpm-flexprint.vercel.app`)
5. Deploy and copy your Render URL (e.g. `https://flexprint-manager-api.onrender.com`).
6. Open Render → **Shell** (or run locally against production `MONGODB_URI`) and run once:
   ```bash
   npm run seed
   ```

### Step 3: Deploy Frontend on Vercel
1. In [Vercel](https://vercel.com) → **Add New → Project** → select the same GitHub repo.
2. Configure:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add **Environment Variable**:
   - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com/api/v1`
4. Click **Deploy** (`frontend/vercel.json` is already included so page refreshes on `/dues`, `/orders/new`, `/payments`, etc. work smoothly without 404s).
5. Copy your final Vercel URL and paste it into Render's `CORS_ORIGIN` env var, then redeploy Render.

---

## Quick Verification Before Deploying

```bash
# Backend tests (uses MONGODB_TEST_URI or isolated flexprint_test DB on Atlas)
cd backend && npm test

# Frontend tests & production build
cd frontend && npm test && npm run build
```

> **Note:** Render's free tier sleeps after ~15 minutes of inactivity, so the very first login of the day may take ~30 seconds to wake up.
