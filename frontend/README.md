# FPM — Frontend

React + Vite + Tailwind CSS UI for **FlexPrint Manager**.

## Setup
```bash
npm install
cp .env.example .env   # VITE_API_BASE_URL=/api/v1 for local dev proxy
npm run dev            # http://localhost:5173
```

## Scripts
- `npm run dev` — Start Vite dev server (proxies `/api` → `http://localhost:5000`)
- `npm run build` — Production build to `dist/`
- `npm test` — Run Vitest + React Testing Library tests

## Vercel Deployment
- **Root Directory:** `frontend`
- **Framework Preset:** `Vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Env Var:** `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api/v1`

`vercel.json` is included for SPA route rewrites.
