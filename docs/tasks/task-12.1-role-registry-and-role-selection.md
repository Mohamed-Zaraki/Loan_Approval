# Task 12.1 — Role registry and dedicated role selection page

**User Story 12:** As a user, the system must allow me to select my role and access the matching workspace.

**Branch:** `Task-12.1-Role-registry-and-dedicated-role-selection-page`

## What was implemented (Frontend only)

- **Role registry (`src/roles.ts`):**
  - Added `UserRole`, `RoleDefinition` and `ROLE_DEFINITIONS` for Client, IT Admin, Domain Expert, AI Expert and Domain + AI Expert.
  - Added sessionStorage helpers (`readSelectedRole`, `storeSelectedRole`, `clearSelectedRole`) with an 8-hour TTL, plus `roleToExpertTrack`, `isExpertRole`, `canManageRulesRole` and `canAccessWorkspaceRole`.
- **Role selection page (`src/components/RoleSelectionPage.tsx`):**
  - Dedicated `/roles` page with a card per role (icon, label, description, capability tags).
  - Selecting a role stores it in `sessionStorage` and redirects to the matching interface: Client → `/client`, IT Admin → `/manager`, Domain / AI / Hybrid experts → `/expert?track=<role>`.
- **Routing and entry point (`src/App.tsx`, `src/pages/LandingPage.tsx`, `src/styles.css`):**
  - Added the `/roles` view route and a "Choose your role" action on the landing hero.
  - Added responsive styles for the role selection grid and cards.
