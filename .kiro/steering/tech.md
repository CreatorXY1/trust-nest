# Tech Stack

## Frontend
- **React 19** with JSX (no TypeScript)
- **Vite 7** — dev server on port 5173, proxies `/api` and `/socket.io` to port 4000
- **Tailwind CSS v4** via `@tailwindcss/vite` plugin
- **React Router v7** for client-side routing
- **Socket.IO client v4** for real-time messaging
- **tus-js-client** for resumable file uploads

## Backend
- **Node.js + Express 5** (`server.cjs` — CommonJS)
- **PostgreSQL** via `pg` (Pool); supports `DATABASE_URL` or individual `PG*` env vars
- **Socket.IO v4** for real-time events
- **JWT** (`jsonwebtoken`) for auth; tokens stored in `localStorage` as `tn_token`
- **bcryptjs** for password hashing (12 salt rounds)
- **Redis** via `ioredis`; falls back to in-memory Map if `REDIS_URL` is not set
- **Stripe** for escrow payments (graceful mock mode if `STRIPE_SECRET_KEY` not set)
- **AWS S3** (`aws-sdk`) for file storage (falls back to local if credentials not set)
- **Multer** for multipart file uploads (memory storage)

## Admin App
- **Python + Tkinter** desktop application (`admin_system/admin_app.py`)
- Packaged to `.exe` via **PyInstaller**

## Key Environment Variables
```
DATABASE_URL=postgresql://...
JWT_SECRET=...
CLIENT_ORIGIN=http://localhost:5173
STRIPE_SECRET_KEY=...
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_REGION=ap-southeast-1
REDIS_URL=...
PASSWORD_RESET_EMAIL_PROVIDER=console|sendgrid|resend
SENDGRID_API_KEY=...
ADMIN_COMPANY_EMAIL_DOMAIN=...
ADMIN_INVITE_TTL_HOURS=168
```

## Common Commands
```bash
npm run dev          # Start both Vite client (5173) and Express server (4000) concurrently
npm run dev:client   # Vite only
npm run dev:server   # Express only
npm run build        # Vite production build → dist/
npm run lint         # ESLint
npm run preview      # Preview production build

npm run admin:app    # Run Python admin app directly
npm run admin:build  # Package admin app to .exe via PyInstaller
npm run admin:promote -- admin@email.com  # Manually promote user to admin
```
