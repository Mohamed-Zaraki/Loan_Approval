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
- `src/pages/ExpertWorkspace.tsx` — workspace frame and area outlet.
- `src/components/ExpertHeader.tsx` — expert name, model name, version, environment badge, sign-out.
- `src/components/WorkspaceNav.tsx` — Overview, Predictions, Evaluation; active area in the URL.
- `src/auth.ts` — expert session helpers (restore, store, clear, expiry handling).
- `src/App.tsx` — `/expert/login` and `/expert` route wiring.
- `src/styles.css` — workspace and sign-in styles, desktop and mobile.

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

- No `/expert` code exists yet; this task creates the module's entry point.
- The session contract is still open (see the open questions in
  [EXPERT_USER_STORIES_TASKS.md](../EXPERT_USER_STORIES_TASKS.md)): either the existing manager
  session endpoint gains an `expert` role, or the module gets a dedicated login endpoint.
