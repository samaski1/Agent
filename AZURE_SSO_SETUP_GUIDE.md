# 🚀 Microsoft Teams SSO & Enterprise Setup Guide

This guide details the complete configuration required to run the **Deloitte PMO Enterprise Platform** with Microsoft Teams / Entra ID Single Sign-On (SSO) on any machine or organizational environment.

---

## 📦 1. Installation & Dependencies

To set up the project on a new or existing system, install dependencies for both microservices:

### Backend Microservice:
```bash
cd backend
npm install
```

### Frontend Application:
```bash
cd frontend
npm install
```

---

## 🔑 2. Azure Entra ID (Azure AD) App Registration Setup

1. Open **[Azure Portal](https://portal.azure.com)** and navigate to **Microsoft Entra ID** → **App Registrations**.
2. Click **New registration** or select your existing App Registration.
3. Configure the following settings:
   - **Supported Account Types**: Select:
     - `Accounts in any organizational directory (Any Microsoft Entra ID directory - Multitenant) and personal Microsoft accounts` (for all corporate work & personal accounts).
     - OR `Accounts in this organizational directory only` (if restricted strictly to your organization's tenant).
   - **Platform Configuration / Redirect URI**:
     - Platform Type: **Single-Page Application (SPA)**
     - Redirect URI: `http://localhost:5173/redirect.html` (for local dev) or `https://yourdomain.com/redirect.html` (for production).
   - **API Permissions** (Grant Admin Consent):
     - `Microsoft Graph` → `User.Read` (Delegated)
     - `openid` (Delegated)
     - `profile` (Delegated)
     - `email` (Delegated)

---

## ⚙️ 3. Environment Variables Configuration

Create or update `backend/.env` with your organization's credentials:

```env
# Server Port
PORT=5000

# PostgreSQL / Supabase Database Connection
DATABASE_URL=postgresql://postgres.ccvtpdcpwchxxsscjjee:Nothing%40nothing0032@aws-1-ap-south-1.pooler.supabase.com:6543/postgres

# Session Secret Key
JWT_SECRET=f95d3e0984ba038cc91b29a28e75e11d13db9b8918237ba51c6b8ee9e54d8b94f

# Microsoft Entra ID OAuth 2.0 Credentials
MICROSOFT_CLIENT_ID=fade73ef-3892-478c-a3ba-7b0b6442375e
MICROSOFT_CLIENT_SECRET=
MICROSOFT_TENANT_ID=common
MICROSOFT_REDIRECT_URI=http://localhost:5173/redirect.html

# Frontend Application Origin
FRONTEND_URL=http://localhost:5173
```

---

## 🚀 4. Running the Platform

### Start Backend Microservice:
```bash
cd backend
npm start
```
*Backend will run on `http://localhost:5000` connected to PostgreSQL.*

### Start Frontend Application:
```bash
cd frontend
npm run dev
```
*Frontend will run on `http://localhost:5173`.*

---

## 🛡️ 5. Authentication Flow Summary

1. User clicks **Sign in with Teams SSO** on `http://localhost:5173/login`.
2. Browser initiates authorization with Microsoft Entra ID.
3. User completes authentication on Microsoft's secure gateway.
4. Microsoft returns authorization code to `http://localhost:5173/redirect.html`.
5. `redirect.html` forwards code to backend `/api/auth/microsoft/callback`.
6. Backend exchanges code via Microsoft Graph `GET /v1.0/me`, extracts user display name, email, and Teams photo, and upserts PostgreSQL `users` database.
7. Backend signs JWT session cookie and lands user directly on the **PMO Platform Dashboard**.
