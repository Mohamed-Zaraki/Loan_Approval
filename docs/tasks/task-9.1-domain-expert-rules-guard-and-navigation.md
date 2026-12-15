# Task 9.1 — Domain Expert Rules Guard & Workspace Navigation

**User Story 9:** As a Domain Expert, the system must allow me to securely access my dedicated workspace using my login credentials so that I can manage loan eligibility rules. The system should verify my identity and prevent unauthorized users from accessing the rules management interface.

**Branch:** `Task-9.1-Domain-expert-rules-guard-and-navigation`

## What was implemented (Frontend only)

- **Identity & Role Authorization Guard (`src/auth.ts`):**
  - Added `canManageLoanRules(session)` verifying both an authenticated `expert` role and an authorized Domain Expert track (`domain` or `hybrid`), refusing `ai`-only sessions.
- **Protected Rules Route & Navigation (`src/components/WorkspaceNav.tsx`, `src/pages/ExpertWorkspace.tsx`):**
  - Added **Eligibility Rules** (`/expert/rules`) to workspace navigation and overview cards.
  - Unauthenticated users remain blocked by `ExpertRoute` (redirected to `/expert/login`), and authenticated non-domain sessions (`ai` track) are presented with `RulesAccessDenied` instead of the rules management interface.
