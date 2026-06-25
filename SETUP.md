# Setup & Deployment Guide: PMO AI Agent Monorepo

This repository contains the complete code for the **PMO AI Agent Platform**, structured as a monorepo containing a **`frontend`** (React/Vite/Tailwind client app) and a **`backend`** (Express API server).

This guide provides instructions to set up, run, and deploy the platform on any target machine, including running in **Development Mode** (dual-process) and **Serverwise Mode** (unified single-port production server).

---

## 📂 Repository Folder Structure

```text
linear-pmo-monorepo/
├── package.json              # Monorepo root configuration & execution scripts
├── package-lock.json         # Root lockfile for monorepo toolings
├── README.md                 # Main overview guide
├── SETUP.md                  # Detailed installation & deployment guide (this file)
│
├── frontend/                 # Client React Application
│   ├── src/                  # React components, pages, context, and styles
│   ├── public/               # Static assets
│   ├── package.json          # Frontend dependencies (React 19, Tailwind CSS v4, Radix, Recharts)
│   ├── vite.config.js        # Vite + Tailwind compiler setup
│   └── components.json       # shadcn component layout settings
│
└── backend/                  # Server API Application
    ├── server.js             # Express routes, file uploads, PDF parsers & fallbacks
    ├── models.js             # Mongoose schemas for chat logs and sessions
    ├── package.json          # Backend dependencies (Express, Mongoose, Multer, pdf-parse)
    └── uploads/              # Dynamic folder for user document attachments (PDFs/Images)
```

---

## 🛠️ Complete Library Catalog

All libraries have been predefined in the configuration files. Running the install commands will pull them down automatically.

### 1. Root Workspace
* **`concurrently` (^8.2.2)**: Used to launch and run the frontend and backend servers together in a single terminal.

### 2. Frontend Client (`frontend/package.json`)
* **Core & Router**:
  - `react` & `react-dom` (^19.2.6) - React 19 Core engine.
  - `react-router-dom` (^7.18.0) - Declarative routing for single-page components.
* **Styling & Assets**:
  - `tailwindcss` & `@tailwindcss/vite` (^4.3.1) - The new Tailwind CSS v4 compiler and plugin.
  - `@fontsource-variable/geist` (^5.2.9) - Premium sans-serif font face.
  - `lucide-react` (^1.21.0) - Modern outline iconography.
* **Visual Data & Charts**:
  - `recharts` (^3.8.0) - SVG charts (Bar, Area, Pie/Donut).
* **Animations**:
  - `motion` (^12.40.0) - Framer Motion v12 physics-based transitions.
  - `tw-animate-css` (^1.4.0) - Utility wrapper for CSS animations.
* **shadcn / Radix primitives**:
  - `radix-ui` (^1.6.0) - Accessible unstyled layout engines (Dialog, Popover, HoverCard).
  - `class-variance-authority` (^0.7.1) - Manages complex component styling variants.
  - `tailwind-merge` & `clsx` - Merges class overrides safely.
* **Vite & Compilation Toolings**:
  - `vite` (^8.0.12 - *dev*) - Modern bundler and dev server powering local development.
  - `@vitejs/plugin-react` (^6.0.1 - *dev*) - Official Vite plugin for React JSX compilation and fast hot reload.

### 3. Backend Server (`backend/package.json`)
* **API Server & CORS**:
  - `express` (^4.19.2) - Node.js web routing framework.
  - `cors` (^2.8.5) - Enables cross-origin requests from the client.
* **Data Persistence**:
  - `mongoose` (^8.4.1) - MongoDB connector and document schemas.
* **File Uploads & Analysis**:
  - `multer` (^2.2.0) - Handles dynamic multi-part form file attachments uploads.
  - `pdf-parse` (^2.4.5) - Extracts raw text from uploaded PDF briefings.
* **Configuration**:
  - `dotenv` (^16.4.5) - Integrates `.env` variables.
  - `nodemon` (^3.1.3 - *dev*) - Live-reloads Express server during development.

---

## ⚙️ Step 1: Configure Environment Variables

Create `.env` configuration files inside both directories to authorize AI APIs and databases:

### 1. Frontend Environment File (`frontend/.env`)
Create a file at `frontend/.env` with the following content:
```env
VITE_OPENROUTER_API_KEY="your_openrouter_api_key_here"
```
*(Provide your OpenRouter API key to authorize GPT-4o-mini request cycles inside the PMO AI chat assistant)*.

### 2. Backend Environment File (`backend/.env`)
Create a file at `backend/.env` with the following content:
```env
PORT=5000
MONGODB_URI="your_mongodb_connection_string_here"
```
*(If you do not have MongoDB running, you can leave `MONGODB_URI` blank or omit it entirely. The backend will automatically detect the absence of MongoDB and fall back to local disk storage using `backend/db_fallback.json` without crashing).*

---

## 🚀 Step 2: Running the Application

### Mode 1: Development Mode (Concurrently - Dual Port)
Use this mode when making changes to frontend/backend code. It runs Vite on port `5173` (with hot module reloading) and Express on port `5000`.

1. **Install dependencies in the root workspace**:
   ```bash
   npm install
   ```
2. **Install subproject dependencies**:
   ```bash
   npm run install-all
   ```
3. **Launch the development servers**:
   ```bash
   npm run dev
   ```
4. **Open the App**: Navigate to `http://localhost:5173/` in your browser.

---

### Mode 2: Serverwise Mode (Unified Production Server - Single Port)
Use this mode to deploy the project to production. The React frontend is compiled into optimized static HTML/JS/CSS assets, and the Express backend serves them directly on a single port (default: `5000`).

1. **Build the Frontend Assets**:
   ```bash
   npm run build --prefix frontend
   ```
   *(This compiles static assets and saves them to `frontend/dist/`)*.

2. **Run the Backend Server**:
   ```bash
   npm start --prefix backend
   ```
   *(The Express server detects that `frontend/dist/` exists and begins serving the client on port `5000`)*.

3. **Open the App**: Navigate to `http://localhost:5000/` in your browser. You only need to run one single port service.

#### 💡 Production Deployment with PM2 (Continuous Server Operation)
To keep the serverwise process running continuously in the background on your host machine, you can use **PM2**:
```bash
# Install PM2 globally (requires administrator/root permissions)
npm install -g pm2

# Build the frontend assets
npm run build --prefix frontend

# Launch the backend server with PM2
cd backend
pm2 start server.js --name "pmo-ai-platform"

# Save the PM2 list to start automatically on system reboot
pm2 save
pm2 startup
```

---

## 🛡️ local Database Fallback resilience
The backend Express engine is built to be completely offline-resilient:
* If the MongoDB connection fails or is unavailable, the backend reads and writes session records, upload details, and message histories locally in `backend/db_fallback.json`.
* Once MongoDB is restored or provided, a bulk synchronization is run to merge local changes into MongoDB.

## 🧩 Do I need to run `shadcn init` on a new system?
**No.**
`shadcn/ui` components are compiled directly as local source code (e.g., `frontend/src/components/ui/` and `frontend/src/components/animate-ui/...`).
Because all these component source files are already committed to the repository, they will be cloned onto the new system automatically. Simply running the standard install script (`npm run install-all`) installs all necessary underlying dependencies (like Radix UI and Tailwind CSS utilities), making them work out-of-the-box!

---

## 📥 Syncing Updates (Downloading Changed Files Only)

If you already have the repository set up on another system and want to pull *only the recently changed files* without cloning the entire repository or performing manual copying, you can use the following methods:

### Method 1: Automated Downloader Script (Double-Click - Windows)
1. Navigate to the root directory of the project on the other machine.
2. Double-click the **`download_changes.bat`** file.
3. This will launch **`download_changes.ps1`** inside PowerShell, which automatically fetches only the 12 modified files directly from the raw GitHub master branch and overwrites them locally.

### Method 2: Standard Git Pull (Recommended)
If the project is cloned as a Git repository, you can pull only the updated commits using standard Git:
```bash
git pull origin main
```
*(This will efficiently download only the modified code lines without fetching the entire codebase again)*
