# Task 5.1 — Expert sign-in and protected workspace access

**User story:** Secure access to the dedicated workspace
**Branch:** `Task-5.1-Expert-sign-in-and-protected-workspace-access`

## Description

The entry point of the Domain AI Expert module: a dedicated sign-in screen for domain experts,
the session that survives a refresh, the guard that refuses anonymous or non-expert visitors,
and the workspace shell that identifies the expert and the model under review and links the
evidence areas.

## Implementation files

- `src/pages/ExpertLoginPage.tsx` — sign-in screen, client-side validation, single error banner.
- `src/components/ExpertRoute.tsx` — session guard, loading state, `returnTo` redirect, role check.
- `src/pages/ExpertWorkspace.tsx` — workspace frame, overview and area placeholders.
- `src/components/ExpertHeader.tsx` — expert name, model name, version, environment badge, sign-out.
- `src/components/WorkspaceNav.tsx` — Overview, Predictions, Evaluation; active area in the URL.
- `src/components/ExpertSessionContext.tsx` — session context and `useExpertSession` hook.
- `src/api/expertAuth.ts` — frontend session adapter (sign in, restore, sign out, expiry).
- `src/api/errors.ts` — `ApiError` with the HTTP status, used for the 401 flow.
- `src/auth.ts` — expert session types, validation and helpers.
- `src/expertTracks.ts` — the three expert doors (Domain_EXPERT, AI-EXPERT, D_EXPERT+AI), their labels and the `?track=` helpers.
- `src/App.tsx` — `/expert/login` and `/expert` route wiring.
- `src/pages/LandingPage.tsx` — five landing doors: Domain_EXPERT, USER, IT-ADMIN, AI-EXPERT, D_EXPERT+AI.
- `src/styles.css` — workspace, sign-in and role-picker styles, desktop and mobile.

> **Frontend-only for now.** The backend has no expert endpoint yet, so
> `src/api/expertAuth.ts` signs the expert in locally and keeps the session in
> `sessionStorage`. It follows the contract the API will expose later
> (`POST /expert/auth/login`, `GET /expert/auth/me`, `POST /expert/auth/logout`);
> replacing the three functions with `httpApi` calls is the only change needed
> when that endpoint exists. The demo credentials are `VITE_EXPERT_*` values in
> `.env.example` and are not real security.

## What it does

- `/expert/login` renders an email field, a password field and a show/hide password toggle, built
  from the existing `Fields.tsx` primitives.
- `validateExpertLogin()` blocks an empty or malformed email and an empty password, with inline
  messages and focus on the first invalid field.
- The submit button is disabled and shows a busy state while the request is in flight, so a double
  click cannot send two sign-in attempts.
- A rejected sign-in renders one banner: "Incorrect email or password." It never says which field
  was wrong.
- `ExpertRoute` renders a loading state while the session is checked, the workspace when the
  session is valid, and a redirect to `/expert/login` otherwise, keeping the attempted path as
  `returnTo`.
- The session is restored from the stored token on reload; sign-out clears it and returns to
  sign-in; a `401` from any workspace request clears it and redirects with a "session expired"
  message.
- The role claim is checked: a valid session without the `expert` role is refused.
- The header shows the expert's name, the model under review, its version and the environment,
  for example `loan-risk · v1.4 · staging`.
- Navigation exposes **Overview**, **Predictions** and **Evaluation**, with the active area
  reflected in the URL; the layout is a single column on small screens and a header-plus-content
  grid on desktop, and the content area has explicit loading, empty and error states.
- The landing page exposes five role doors: **Domain_EXPERT**, **USER**, **IT-ADMIN**,
  **AI-EXPERT** and **D_EXPERT+AI**. USER opens `/client`, IT-ADMIN opens `/manager`, and the three
  expert doors open the same workspace with `?track=domain|ai|hybrid`; the chosen role is carried
  through sign-in, the header and every workspace link.

## Acceptance criteria

- **AC1** — Opening `/expert` without a valid session shows the sign-in page; workspace content is
  never rendered or fetched before the session is confirmed.
- **AC2** — A correct email and password open the workspace; a wrong email or password keeps the
  expert on the sign-in page with one clear error and no hint about which field was wrong.
- **AC3** — Reloading the page keeps the expert signed in; signing out clears the session and
  returns to the sign-in page.
- **AC4** — The header shows the expert's name, the model under review, its version and the
  environment.
- **AC5** — A `401` from a workspace request clears the session and returns to sign-in with a
  "session expired" message.
- **AC6** — A signed-in client or manager account that reaches `/expert` is refused and
  redirected, not shown the workspace.
- **AC7** — The Predictions and Evaluation areas are reachable from the navigation at desktop and
  mobile widths.

## Definition of done

An empty form is blocked inline, wrong credentials show the single error and keep the expert on
the page, correct credentials navigate to `/expert`, a refresh keeps the expert signed in, opening
`/expert` without a session never renders workspace content, a client or manager session is
refused, and the header names the expert and the model version.

## Notes

- This task creates the module's entry point; the Predictions and Evaluation areas show explicit
  empty states until [Task 5.2](task-5.2-predictions-evaluation-validation.md) loads their data.
- Authentication is frontend-only in this branch: the adapter keeps the session for 8 hours, so a
  refresh keeps the expert signed in and an expired session returns to sign-in with a message.
- The session contract the adapter mirrors is the dedicated `/expert/auth/*` endpoints, so it can
  be swapped for HTTP calls without touching the guard or the workspace.
