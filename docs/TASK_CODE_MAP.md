# Frontend tasks — where each one lives in the code

Every task has a `>>> START` and a `<<< END` banner around its code.
Line numbers are for the current `main`.

| Task | Name | File | Start | End |
|---|---|---|---|---|
| **1.1** | Build the manager review queue with portfolio stats, search, status filters and sorting | `src/pages/AdminPage.tsx` | line 2 | line 423 |
| **1.2** | Implement the review drawer with eligibility scoring, proof-of-income preview and the approve/deny decision | `src/components/ApplicationDrawer.tsx` | line 2 | line 430 |
| **2.1** | Implement the submit flow: step validation, reference generation and persistence | `src/pages/ClientPage.tsx` | line 290 | line 365 |
| **2.2** | Build the confirmation screen and the client tracking timeline | `src/pages/ClientPage.tsx` | line 911 | line 1074 |
| **3.1** | Implement the applicant step with CNIB, age, occupation, family and employment inputs | `src/pages/ClientPage.tsx` | line 462 | line 569 |
| **3.2** | Implement the finances and loan term steps with live payment and debt ratio assessment | `src/pages/ClientPage.tsx` | line 573 | line 907 |
| **4.1** | Build the responsive three-step form layout, stepper and sticky summary panel | `src/pages/ClientPage.tsx` | line 369 | line 457 |
| **4.2** | Implement reusable field controls and the drag-and-drop proof-of-income upload | `src/components/Fields.tsx` | line 2 | line 179 |
| **4.2** | Implement reusable field controls and the drag-and-drop proof-of-income upload | `src/components/DocumentUpload.tsx` | line 2 | line 158 |

## Banners

```ts
// ======================================================================
// >>> TASK 2.1 — SUBMIT FLOW — START
// ======================================================================
   ... the code of Task 2.1 ...
// ======================================================================
// <<< TASK 2.1 — SUBMIT FLOW — END
// ======================================================================
```
