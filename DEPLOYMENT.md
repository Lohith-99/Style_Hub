# StyleHub Cloud Production Deployment Guide (Vercel + Render + Neon)

This guide covers every exact step required to deploy **StyleHub** online using:
- **Database**: Neon PostgreSQL (serverless Postgres with pooled + direct URLs)
- **Backend API & Socket.IO**: Render Web Service
- **Frontend Web App**: Vercel
- **Product Images**: Cloudinary
- **AI Shopping Assistant**: Google Gemini API
- **WhatsApp Messaging**: Meta WhatsApp Business Cloud API

> **Important Security Rules**
> - Never commit `.env`, `backend/.env`, or `frontend/.env` files.
> - Never put `GEMINI_API_KEY`, `WA_ACCESS_TOKEN`, `META_APP_SECRET`, `CLOUDINARY_API_SECRET`, or `JWT_*_SECRET` inside `VITE_*` frontend variables.
> - All purchases, billing, returns, and payments happen physically inside the store via the POS module—never online.

---

## Step 1: Provision Neon PostgreSQL Database

1. Sign in to **[Neon Console](https://console.neon.tech)** and click **New Project**.
   - Name: `stylehub-prod`
   - PostgreSQL Version: `16`
   - Region: Choose the region closest to your store and Render backend (e.g., `aws-ap-south-1` / Mumbai or `aws-us-east-1`).
2. Inside your Neon project dashboard, go to **Connection Details**.
3. Copy **two** connection strings (ensure `?sslmode=require` is included on both):
   - **Pooled connection string** (contains `-pooler` in hostname) → use for **`DATABASE_URL`**
   - **Direct connection string** (unpooled hostname) → use for **`DIRECT_URL`** (required by Prisma production migrations).

---

## Step 2: Configure External Service Credentials (Optional until Go-Live)

### A. Cloudinary (Product Images)
1. Log in to **[Cloudinary Console](https://cloudinary.com/console)**.
2. From the **Dashboard**, copy:
   - `CLOUDINARY_CLOUD_NAME`
   - `CLOUDINARY_API_KEY`
   - `CLOUDINARY_API_SECRET`

### B. Google Gemini API (AI WhatsApp Assistant)
1. Visit **[Google AI Studio](https://aistudio.google.com/apikey)**.
2. Click **Create API Key** and copy it into `GEMINI_API_KEY`.
3. Set `GEMINI_MODEL=gemini-2.5-flash`.

### C. Meta WhatsApp Business Cloud API
1. Go to **[Meta for Developers](https://developers.facebook.com)** → Create App → **Business** → Add **WhatsApp**.
2. Under **WhatsApp → API Setup**, copy:
   - `WA_PHONE_NUMBER_ID`
   - `WA_BUSINESS_ACCOUNT_ID`
   - Permanent System User Token → `WA_ACCESS_TOKEN`
3. Under **App Settings → Basic**, copy **App Secret** → `META_APP_SECRET`.
4. Choose any strong random string for `WA_VERIFY_TOKEN` (you will enter this exact string in Meta Webhook setup after deploying Render).

---

## Step 3: Deploy Backend on Render

You can deploy either via the included **`render.yaml` Blueprint** or manually as a **Web Service**:

1. Push your repository to GitHub/GitLab (verify `.env` files are ignored by `.gitignore`).
2. Open **[Render Dashboard](https://dashboard.render.com)** → **New +** → **Web Service** (or **Blueprint** pointing to your repo).
3. Configure service settings:
   - **Name**: `stylehub-api`
   - **Root Directory**: `backend`
   - **Runtime**: `Node`
   - **Build Command**:
     ```bash
     npm ci && npx prisma generate && npx prisma migrate deploy
     ```
   - **Start Command**:
     ```bash
     npm start
     ```
   - **Health Check Path**: `/health`
4. Add **Environment Variables** in Render → **Environment**:
   - `NODE_ENV` = `production`
   - `PORT` = `10000`
   - `DATABASE_URL` = *(Neon Pooled Connection String with `?sslmode=require`)*
   - `DIRECT_URL` = *(Neon Direct Connection String with `?sslmode=require`)*
   - `JWT_ACCESS_SECRET` = *(Generate 64-char random hex)*
   - `JWT_REFRESH_SECRET` = *(Generate 64-char random hex)*
   - `JWT_ACCESS_EXPIRES_IN` = `15m`
   - `JWT_REFRESH_EXPIRES_IN` = `7d`
   - `FRONTEND_URL` = `https://your-vercel-domain.vercel.app` *(update once Vercel URL is live)*
   - `CORS_ORIGINS` = `https://your-vercel-domain.vercel.app`
   - `BACKEND_URL` = `https://your-render-service.onrender.com`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
   - `GEMINI_API_KEY`, `GEMINI_MODEL`=`gemini-2.5-flash`
   - `WA_PHONE_NUMBER_ID`, `WA_BUSINESS_ACCOUNT_ID`, `WA_ACCESS_TOKEN`, `WA_API_VERSION`=`v21.0`, `WA_VERIFY_TOKEN`, `META_APP_SECRET`
   - `REDIS_URL` = *(Optional: Render Key Value / Upstash Redis URL; leave empty to use built-in in-process async queue fallback)*
5. Click **Deploy Web Service**.
6. Verify your live backend health check:
   - Open `https://<your-render-service>.onrender.com/health`
   - Confirm `"database": "connected"` and `"success": true`.

---

## Step 4: Run Production Database Migration & Initial Seed

If your Render build command already runs `npx prisma migrate deploy`, the schema is migrated on every deploy. To apply the non-negative inventory constraint & seed initial tiers/admin account on Neon:

1. From your local machine (with `DATABASE_URL` & `DIRECT_URL` pointing temporarily to Neon in your shell, OR inside Render **Shell** tab):
   ```bash
   cd backend
   npx prisma migrate deploy
   node prisma/seed.js
   ```
2. **Immediately after first login in production**, change the seeded Admin & Staff passwords (`admin@stylehub.store` / `staff@stylehub.store`) via Account Settings or `POST /api/v1/users/change-password`.

---

## Step 5: Deploy Frontend on Vercel

1. Open **[Vercel Dashboard](https://vercel.com/new)** → Import your Git repository.
2. Configure Project Settings:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `frontend`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Add **Environment Variables** in Vercel:
   - `VITE_API_URL` = `https://<your-render-service>.onrender.com/api/v1`
   - `VITE_SOCKET_URL` = `https://<your-render-service>.onrender.com`
4. Click **Deploy**.
5. Once Vercel gives you the production domain (e.g., `https://stylehub-boutique.vercel.app`):
   - Go back to **Render → Environment** and set:
     - `FRONTEND_URL` = `https://stylehub-boutique.vercel.app`
     - `CORS_ORIGINS` = `https://stylehub-boutique.vercel.app`
   - Trigger a manual redeploy (or Save Changes) on Render so CORS and Store QR URLs use your live Vercel domain!

---

## Step 6: Connect Meta WhatsApp Webhook to Render

1. In **[Meta Developer Console](https://developers.facebook.com)** → **WhatsApp → Configuration → Webhook**:
   - **Callback URL**: `https://<your-render-service>.onrender.com/api/v1/whatsapp/webhook`
   - **Verify Token**: *(exact value of `WA_VERIFY_TOKEN` in Render)*
2. Click **Verify and Save**.
3. Under **Webhook Fields**, subscribe to **`messages`**.
4. Verify in StyleHub Admin → **Store Settings** & **WhatsApp & AI** that Meta WhatsApp and Gemini AI show **Live API Active**.
