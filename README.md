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

You need to initialize and run both services. We recommend opening two separate terminal windows.

### Terminal 1: Backend Server (`backend/`)

1. Navigate to the backend folder:
   ```bash
   cd backend
   ```
2. Install Node dependencies:
   ```bash
   npm install
   ```
   *This command automatically installs all required backend libraries:*
   - `express` (routing framework)
   - `mongoose` (database connector)
   - `cors` (enables cross-origin client requests)
   - `multer` (handles file attachments uploads)
   - `pdf-parse` (extracts text content from uploaded PDFs)
   - `dotenv` (loads environmental parameters)
3. Start the server:
   ```bash
   npm start
   ```
   *The console will output:* `[Server] Backend microservice running on port 5000`.

---

### Terminal 2: Frontend Client (`frontend/`)

1. Navigate to the frontend folder:
   ```bash
   cd frontend
   ```
2. Install Node dependencies:
   ```bash
   npm install
   ```
   *This command automatically installs all libraries configured in the package, including:*
   - **React 19 & React Router DOM** (UI rendering and routing)
   - **Tailwind CSS v4 & @tailwindcss/vite** (CSS compiler and Vite integration)
   - **shadcn** (UI CLI configuration libraries)
   - **Radix UI** (underlying primitives like Popovers, Dialogs, Hover-cards)
   - **Motion (Framer Motion)** (spring and layout animations)
   - **Recharts** (analytical charts and data visualization)
   - **Lucide React** (icons library)
   - **class-variance-authority** & **tailwind-merge** (utility libraries)
3. Run the development server:
   ```bash
   npm run dev
   ```
   *The console will display the local address:* `http://localhost:5173/`. Open this link in your browser to run the application.

---

## Do I need to run `shadcn init` or `shadcn add` on the new system?

**No.** 

Unlike traditional libraries, `shadcn/ui` generates components as local code files inside your project directory (e.g., `src/components/ui/hover-card.jsx` and `src/components/animate-ui/...`). 
* Because these component files are **already committed to the GitHub repository**, they are cloned directly onto the new system.
* Running `npm install` in the `frontend` folder will install all necessary underlying dependencies (like Radix UI and Tailwind CSS utilities) automatically.
* The components will work right out of the box with no extra setup!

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
