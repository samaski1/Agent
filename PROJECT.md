# Project: Workspace Management & Access System

## Architecture
- **Multi-Tenant Workspace Layer**: Layered on top of existing authentication without altering existing JWT sessions, quick-role switching, or platform account access requests.
- **Backend Architecture**: Express.js + Sequelize ORM with SQLite storage (`backend/database.sqlite` / `:memory:` for testing).
- **Data Models**:
  - `Workspace`: `id` (UUID PK), `name`, `workspace_code` (unique 8+ alphanumeric, e.g., `AMX7-K92P`), `description`, `created_by` (FK to `users.id`), `status` (`'active'`/`'archived'`), timestamps.
  - `WorkspaceMember`: `id` (UUID PK), `workspace_id` (FK), `user_id` (FK to `users.id`), `status` (`'active'`/`'removed'`), `joined_at`, timestamps.
  - `WorkspaceAccessRequest`: `id` (UUID PK), `workspace_id` (FK), `user_id` (FK to `users.id`), `status` (`'pending'`/`'approved'`/`'rejected'`), `reason`, `reviewed_by` (FK to `users.id`), `reviewed_at`, `rejection_reason`, timestamps.
  - `WorkspaceActivity`: `id` (UUID PK), `workspace_id` (FK), `user_id` (FK to `users.id`), `action`, `metadata` (JSON), `created_at`.
- **API Router**: `backend/routes/workspaces.js` mounted at `/api/workspaces` in `backend/server.js`.
- **Frontend Architecture**: React + Vite, React Context (`AppContext.jsx`), pure permission helper (`frontend/src/utils/workspacePermissions.js`), Lucide React icons, dark theme styling with Deloitte green accent (`#86BC25`).
- **Authorization Guard**: Both client-side route guard (`RouteGuard` / `WorkspaceAccessGuard`) and server-side middleware enforcement.

---

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Sequelize Models & Schema | Define 4 Sequelize models (`Workspace`, `WorkspaceMember`, `WorkspaceAccessRequest`, `WorkspaceActivity`) with UUID primary keys and timestamps | M1 | ORIGINAL_REQUEST §R1 |
| 2 | Model Associations & Indexing | Register associations in `backend/models/index.js` and composite index/unique constraint on `(user_id, workspace_id)` for pending requests | M1 | ORIGINAL_REQUEST §R1 |
| 3 | Server Startup Sync | Add `Workspace.sync()` etc. to `backend/server.js` startup sequence | M1 | ORIGINAL_REQUEST §R1 |
| 4 | Workspace Creation API | `POST /api/workspaces` — Manager/PMO only, auto-generates alphanumeric code, auto-enrolls creator as first member | M2 | ORIGINAL_REQUEST §R2 |
| 5 | Workspace Listing & Detail API | `GET /api/workspaces` (my workspaces) & `GET /api/workspaces/:id` (detail for active members; code visible to admin) | M2 | ORIGINAL_REQUEST §R2 |
| 6 | Workspace Archiving API | `PUT /api/workspaces/:id/archive` — Creator or PMO only; blocks subsequent access and code lookups | M2 | ORIGINAL_REQUEST §R2 |
| 7 | Workspace Code Verification & Regeneration | `POST /api/workspaces/verify-code` (public lookup) & `POST /api/workspaces/:id/regenerate-code` (creator/PMO only) | M2 | ORIGINAL_REQUEST §R2 |
| 8 | Access Request Endpoints | `POST /api/workspaces/request-by-code`, `POST /api/workspaces/:id/request-access`, `GET /api/workspaces/:id/requests`, approve & reject endpoints | M2 | ORIGINAL_REQUEST §R2 |
| 9 | Member Management Endpoints | `GET /api/workspaces/:id/members` & `DELETE /api/workspaces/:id/members/:userId` (soft removal setting `status = 'removed'`) | M2 | ORIGINAL_REQUEST §R2 |
| 10 | Notifications & Workspace Activity Logging | Log all actions to `WorkspaceActivity` and create targeted in-app notifications on requests/approvals/rejections/removals | M2 | ORIGINAL_REQUEST §R6 |
| 11 | Centralized Permission Helper | Pure utility functions in `frontend/src/utils/workspacePermissions.js` (`canCreateWorkspace`, `canGenerateWorkspaceCode`, `canManageWorkspace`, `canRequestWorkspace`, `canApproveRequest`) | M3 | ORIGINAL_REQUEST §R3 |
| 12 | Frontend Hub & Creation Pages | `WorkspaceList.jsx` (`/workspaces`) and `CreateWorkspace.jsx` (`/workspaces/create`) with dark theme and `#86BC25` styling | M4 | ORIGINAL_REQUEST §R4 |
| 13 | Frontend Request, Detail & Settings Pages | `RequestWorkspace.jsx`, `WorkspaceDetail.jsx`, `WorkspaceSettings.jsx` with tabs, member lists, request review modals, code copy buttons | M4 | ORIGINAL_REQUEST §R4 |
| 14 | Navigation & Route Guards | Add Workspaces link in `Sidebar.jsx` (Core section) and routes in `App.jsx` with direct-URL membership guard | M4 | ORIGINAL_REQUEST §R4, §R5 |
| 15 | Verification Test Suite Execution | Automated test script `backend/tests/test-workspaces.js` covering all 12 test assertions passing 100% | M5 | ORIGINAL_REQUEST §Acceptance Criteria |
| 16 | Integrity Audit & Production Readiness | Forensic audit verifying genuine logic, clean build, zero regressions, and zero simulated cheats | M6 | ORIGINAL_REQUEST §Acceptance Criteria |

---

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Sequelize Models & Database Layer | Create 4 Sequelize models in `backend/models/`, register in `index.js`, add server startup sync in `server.js` | none | PLANNED |
| M2 | Backend API Routes & Server Authorization | Implement `backend/routes/workspaces.js` with all 14 endpoints, mount in `server.js`, integrate activity logging & notifications | M1 | PLANNED |
| M3 | Centralized Permission Helper | Implement `frontend/src/utils/workspacePermissions.js` with 5 pure helper functions | none | PLANNED |
| M4 | Frontend Pages, Navigation & Access Guard | Implement 5 pages, update `App.jsx`, update `Sidebar.jsx`, implement client-side workspace access guard | M2, M3 | PLANNED |
| M5 | Verification & E2E Test Suite | Implement `backend/tests/test-workspaces.js` covering all 12 test cases and run verification | M2 | PLANNED |
| M6 | Forensic Integrity Audit & Hardening | Independent adversarial and forensic integrity audit | M1, M2, M3, M4, M5 | PLANNED |

---

## Code Layout
- `backend/models/Workspace.js` — Workspace Sequelize model
- `backend/models/WorkspaceMember.js` — WorkspaceMember Sequelize model
- `backend/models/WorkspaceAccessRequest.js` — WorkspaceAccessRequest Sequelize model
- `backend/models/WorkspaceActivity.js` — WorkspaceActivity Sequelize model
- `backend/models/index.js` — Model exports & associations
- `backend/routes/workspaces.js` — Express router for workspace API
- `backend/server.js` — Express app mounting & sync
- `backend/tests/test-workspaces.js` — Verification test script for 12 test cases
- `frontend/src/utils/workspacePermissions.js` — Centralized permissions helper
- `frontend/src/pages/WorkspaceList.jsx` — Hub page listing user workspaces
- `frontend/src/pages/CreateWorkspace.jsx` — Workspace creation form
- `frontend/src/pages/RequestWorkspace.jsx` — Code lookup and access request form
- `frontend/src/pages/WorkspaceDetail.jsx` — Workspace dashboard & tabs
- `frontend/src/pages/WorkspaceSettings.jsx` — Admin settings & code regeneration
- `frontend/src/components/Sidebar.jsx` — Core navigation item
- `frontend/src/App.jsx` — Route configuration & workspace access guard

---

## Interface Contracts

### 1. `POST /api/workspaces`
- Input: `{ name: string, description?: string }`
- Output: `201 Created` `{ id: string, name: string, description: string, workspace_code: string, created_by: string, status: 'active', createdAt, updatedAt }`
- Auth: PMO or Manager

### 2. `POST /api/workspaces/verify-code`
- Input: `{ workspace_code: string }`
- Output: `200 OK` `{ valid: true, workspace: { id: string, name: string, description: string } }` or `404 Not Found` `{ valid: false, error: string }`
- Auth: Any authenticated user

### 3. `POST /api/workspaces/request-by-code`
- Input: `{ workspace_code: string, reason?: string }`
- Output: `201 Created` `{ id: string, workspace_id: string, user_id: string, status: 'pending', reason?: string, createdAt, updatedAt }`
- Errors: `404` (invalid/archived code), `400` (already member), `409` (duplicate pending request)

### 4. `POST /api/workspaces/:id/requests/:requestId/approve`
- Output: `200 OK` `{ message: string, request: WorkspaceAccessRequest, member: WorkspaceMember }`
- Auth: PMO or workspace creator (`workspace.created_by === req.user.id`)

### 5. `POST /api/workspaces/:id/requests/:requestId/reject`
- Input: `{ rejection_reason: string }`
- Output: `200 OK` `{ message: string, request: WorkspaceAccessRequest }`
- Auth: PMO or workspace creator

### 6. `DELETE /api/workspaces/:id/members/:userId`
- Output: `200 OK` `{ message: string }`
- Auth: PMO or workspace creator

### 7. `frontend/src/utils/workspacePermissions.js`
- `canCreateWorkspace(role)` -> `boolean` (true for 'Manager', 'PMO')
- `canGenerateWorkspaceCode(role)` -> `boolean` (true for 'Manager', 'PMO')
- `canManageWorkspace(role, workspace, userId)` -> `boolean` (true for 'PMO', true for 'Manager' if workspace.created_by === userId)
- `canRequestWorkspace(role)` -> `boolean` (true for all authenticated roles)
- `canApproveRequest(role, workspace, userId)` -> `boolean` (true for 'PMO', true for 'Manager' if workspace.created_by === userId)
