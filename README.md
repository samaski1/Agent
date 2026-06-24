# Project Setup & Deployment Guide

This repository contains the complete codebase reorganized into two main directories: **`frontend`** (the React/Vite/Tailwind client app) and **`backend`** (the Express API server).

---

## Prerequisites

Before starting, ensure the following software is installed on the target system:
* **Node.js** (Recommended: Version 18.x or 20.x LTS)
* **npm** (Comes bundled with Node.js)
* **Git** (For cloning the repository)
* **MongoDB** (Optional - the backend runs a local JSON database fallback `db_fallback.json` if MongoDB is unavailable)

---

## Step 1: Clone the Repository

Clone the project to the target machine and navigate into the root folder:

```bash
git clone https://github.com/samaski1/Agent.git
cd Agent
```

---

## Step 2: Configure Environment Variables

The project requires environment files (`.env`) to store keys and connection parameters. Create these files in their respective folders:

### 1. Frontend Environment File
Create a `.env` file inside the `frontend/` folder:
* **Path**: `frontend/.env`
* **Content**:
  ```env
  VITE_OPENROUTER_API_KEY="your_openrouter_api_key_here"
  ```
  *(Replace with your actual OpenRouter API key to power the AI PMO Assistant).*

### 3. Backend Environment File
Create a `.env` file inside the `backend/` folder:
* **Path**: `backend/.env`
* **Content**:
  ```env
  PORT=5000
  MONGODB_URI="your_mongodb_connection_string_here"
  ```
  *(If you do not have MongoDB running, you can omit the `MONGODB_URI` line or leave it empty, and the backend will automatically fall back to saving data locally in `backend/db_fallback.json`).*

---

## Step 3: Install Dependencies & Run

You can choose between two methods to install dependencies and run both services:

### Method A: Monorepo Root Script (Recommended - Single Terminal)

We have configured a root `package.json` with scripts to automatically install all dependencies and run both servers concurrently in a single terminal.

1. **Install root dependencies**:
   ```bash
   npm install
   ```
   *(This installs `concurrently` in the root workspace)*

2. **Install all frontend & backend dependencies**:
   ```bash
   npm run install-all
   ```
   *(This automatically executes `npm install` in both the `frontend/` and `backend/` directories)*

3. **Start both servers concurrently**:
   ```bash
   npm run dev
   ```
   *(This starts the backend on port `5000` and Vite development server on port `5173` simultaneously)*

---

### Method B: Separate Terminals (Traditional Setup)

If you prefer to run or debug the frontend and backend in separate terminal windows:

#### Terminal 1: Backend Server (`backend/`)
1. Navigate to the folder:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the server:
   ```bash
   npm start
   ```

#### Terminal 2: Frontend Client (`frontend/`)
1. Navigate to the folder:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```

---

## Detailed Catalog of Libraries Installed

This project pre-configures all necessary libraries. Running the install commands will install them automatically:

### 1. Root Workspace (`package.json`)
* **`concurrently`**: Allows running multiple NPM commands (such as starting the frontend and backend) simultaneously in a single terminal window.

### 2. Frontend Client (`frontend/package.json`)
* **Core & Routing**:
  - `react` & `react-dom` (React 19 Core)
  - `react-router-dom` (Handles single-page application routing)
* **Styling & Icons**:
  - `tailwindcss` & `@tailwindcss/vite` (Tailwind CSS v4 framework with Vite compilation)
  - `@fontsource-variable/geist` (Geist font family configuration)
  - `lucide-react` (Modern icons set)
* **Animations**:
  - `motion` (Framer Motion v12 animation engine)
  - `tw-animate-css` (Tailwind animations wrapper)
* **Data Visualization**:
  - `recharts` (Analytical charts and graphs)
* **UI Components (shadcn UI)**:
  - `shadcn` (CLI utility configuration libraries)
  - `radix-ui` (Underlying unstyled accessible component primitives like Popovers, Dialogs, Hover-cards)
  - `class-variance-authority` (Manage UI component variants cleanly)
  - `tailwind-merge` & `clsx` (Merge Tailwind CSS classes dynamically)

### 3. Backend Server (`backend/package.json`)
* **Server & Routing**:
  - `express` (Minimalist web framework for Node.js)
  - `cors` (Middleware to enable cross-origin requests from the client)
* **Database**:
  - `mongoose` (MongoDB object modeling library)
* **File Uploads & Parsers**:
  - `multer` (Middleware to handle multi-part file uploads)
  - `pdf-parse` (Extracts text content from uploaded PDFs to provide to the AI Agent)
* **Configuration & Development**:
  - `dotenv` (Loads environmental variables from `.env` files)
  - `nodemon` (Dev dependency to auto-restart the server on code changes)

---

## Do I need to run `shadcn init` or `shadcn add` on the new system?

**No.**

Unlike traditional libraries, `shadcn/ui` compiles components directly as local source code inside your project directory (e.g., `frontend/src/components/ui/...`). 
* Because these component files are **already committed to the GitHub repository**, they are cloned directly onto the new system.
* Running `npm install` in the `frontend` folder installs all necessary underlying dependencies (such as Radix UI primitives and class utility helpers) automatically.
* The components will work right out of the box without any extra setup or CLI execution!

### Adding New Components in the Future (Optional)
If you want to add *new* shadcn components to the project in the future on the new system, you can use the CLI inside the `frontend` directory:
```bash
cd frontend
npx shadcn@latest add <component-name>
```

---

## Production Build & Deployment

To compile a minimized, optimized production bundle of the frontend, run:

```bash
cd frontend
npm run build
```

This generates static deployment assets in the `frontend/dist/` directory, which can be served by any static hosting provider (e.g., Vercel, Netlify, Nginx, or the Express backend).
