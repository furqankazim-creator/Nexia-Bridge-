# Nexia Bridge — Current Role, Privacy, and UX Audit

**Audit date:** 28 December 2026  
**Scope:** Full source-code review and automated test verification across all roles, privacy boundaries, and the seven cross-role weaknesses.  
**Evidence standard:** Every status below is backed by the current workspace code and automated tests run on 28 December 2026.

## Executive status

| # | Finding | Current status |
|---|---|---|
| 1 | Parent accounts and multiple children | **Resolved** — Multi-child selection in Admin Portals and Family Code linking (`POST /api/me/children`) in Parent Header & Settings; API tested. |
| 2 | Parent Targets shows demo-only controls in server mode | **Resolved** — Demo controls and `Pending Review` gated out in server mode; real `savedSessions` shown; discipline chat routing fixed; fixed UI labels bilingual (authored goal text stays as written). |
| 3 | Parent badge and self-closure | **Resolved (partial custom-title i18n)** — Relationship/title field added for Parents; header displays saved title or generic Parent/ولي أمر; PDPL self-account closure (`DELETE /api/me`) wired in Settings. Custom free-text titles display as typed. |
| 4 | Remedial and classroom chat separation | **Resolved** — Separate threads (`contact-teacher` vs. `contact-remedial`) enforced by server policy; startup migration `splitRemedialThread()` (`server/migrations.js`) moves historical remedial messages cleanly; tested. |
| 5 | Upcoming appointment calendar | **Resolved** — Shared timetable (`AppointmentsModal.tsx`, `server/app.js`, `server/notify.js`): therapist assignment per booking, overlap/conflict checks for child and therapist, move/cancel, therapist's own schedule, centre/org opening hours & time zone, family & therapist notifications, and day-before reminders. *(Recurring bookings and attendance check-in remain future enhancements.)* |
| 6 | Parent invoice visibility | **Resolved** — Read-only `GET /api/me/invoices` and Parent `Sessions` display for `issued` and `paid` child invoices only; drafts, void invoices, and other families' invoices are blocked and tested. Configurable currency, VAT, prefix, and payment terms supported in Settings. |
| 7 | Background push and quiet-hours controls | **Resolved (needs EAS release build on physical device)** — Server-side event notifications for every module (`server/notify.js`), Expo push token registration (`mobile/push.ts`), and account-synced `NotificationPrefs.tsx` (push on/off, language, midnight-spanning quiet hours in user's time zone). Demo-only placeholder toggles removed in server mode. |

---

## 1. Role connections and privacy boundaries

These boundaries are enforced by server policy and route guards—not just UI visibility:

| Role | Current access enforced by server | Key privacy boundary |
|---|---|---|
| **Parent** | Linked children (multi-child supported); approved targets; shaped session summaries & optional family notes; home tasks & daily check-ins; permitted per-role family chats; own medical records (with role-based sharing control); upcoming appointments; issued/paid child invoices; own notification preferences & PDPL data export/account closure. | Never receives raw SOAP note text, raw trial data, ABC logs, staff-only colleague notes, supervisor review notes, draft/unapproved targets, invite codes, or draft/void invoices. |
| **Behavior, Speech, OT, Remedial, Classroom Teacher** | Assigned children only (plus non-PII clinical/safety details: preferred name, diagnosis, support level, allergy/medical alert banner, school/classroom, computed age); clinical records & sessions (sessions require an approved goal); own family chat thread; shared timetable; parent-shared medical records. | Never receives raw DOB, National ID, or guardian emergency contact PII on `/api/me`. Cannot approve own goals when approval is on, cannot alter supervisor-signed sessions, and cannot read another role's family chat or another colleague's supervision observations. |
| **Supervisor** | Automatically oversees all active children (full intake profile, editable via `PATCH /api/supervisor/children/:id`) and all active clinical staff in their centre (or whole organisation when org-wide); goal approvals; session sign-off; fidelity/IOA observations & supervision hours CSV; case notes; family chat; templates & signed reports; team change requests. | Medical record access strictly follows the parent's sharing settings. Cannot manage billing, licences, or delete accounts. |
| **Centre Admin / Super Admin** | Operational management of centres (Super Admin), accounts, child intake forms, therapist assignments (therapists only in picker—supervisors follow automatically), seats/billing/invoices, clinic/centre settings (hours, VAT, currency, time zone, logo, two-step toggle), and audit log. | Admin sync read access is strictly restricted by `ADMIN_READ`; raw SOAP notes, ABC records, family chats, audio clips, and medical files are never shared with administrators. Centre Admins are strictly isolated to their own centre. |

**Relevant implementation:** [`server/policy.js`](server/policy.js), [`server/app.js`](server/app.js), [`server/admin.js`](server/admin.js), [`server/notify.js`](server/notify.js), [`server/migrations.js`](server/migrations.js), [`src/utils/threads.ts`](src/utils/threads.ts).

---

## 2. Findings in detail & manual checks

### Weakness 1 — Parents with multiple children
**Status: Resolved and tested.**
- Admin `PortalsTab.tsx` allows selecting multiple children when creating or editing a Parent account.
- Parents can link additional children via Family Code from both the top child dropdown (`Header.tsx`) and `SettingsModal.tsx` (`POST /api/me/children`, followed by `/api/me` reload).
- The server verifies parent role, family sign-up toggle, valid/non-archived child code, and deduplicates links.

**How to check:** In Admin **Portals → Parents**, create/edit a parent linked to two children. Sign in as that parent, open **`Child: <Name>`** in the header (or **Settings**), enter a third child's Family Code, and confirm switching between all three works while an invalid/archived code is rejected.

### Weakness 2 — Parent Targets demo-only controls and Arabic text
**Status: Resolved.**
- Server mode filters Targets to approved goals only, hides `Pending Review` and the unsaved demo score-logging button, displays real `savedSessions` inside the Goal Inspector, adds a clearable discipline filter chip, and routes **Message Specialist** to the goal's actual discipline thread (`OWN_THREAD`).
- All fixed UI labels on Parent Targets and the Goal Inspector have English and Arabic wording; authored clinical text (goal names/definitions) stays as written by the clinician.

**How to check:** Sign in as a Parent in server mode with an approved goal, open **Targets**, switch between **EN** and **العربية**, open **Inspect Target & History**, and tap **Message Specialist**.

### Weakness 3 — Parent relationship badge and account closure
**Status: Resolved (custom free-text titles display as entered).**
- Admin can set an optional **Relationship** (e.g. Mother, Father, Guardian) on Parent accounts (`PortalsTab.tsx`). `Header.tsx` displays that relationship or defaults to `Parent` / `ولي أمر` instead of hardcoding `Mother`.
- `SettingsModal.tsx` exposes parent-only **Close my parent account permanently** (`DELETE /api/me`) with current-password confirmation, removing the login while preserving the child's clinical record at the centre.

**How to check:** Set a parent's Relationship to `Father` in Admin Portals and check the parent header badge. Using a disposable test parent account, test closing the account with a wrong password (rejected) and the right password (closed & signed out).

### Weakness 4 — Remedial and classroom chat threads
**Status: Resolved and tested (including startup data migration).**
- `teacher` owns `contact-teacher` and `remedial` owns `contact-remedial` in both `src/utils/threads.ts` and `server/policy.js`.
- On server startup, `splitRemedialThread()` (`server/migrations.js`) safely migrates historical remedial-teacher messages from `contact-teacher` to `contact-remedial` with fresh sync sequence numbers (idempotent; covered by the `upgrade:` test in `server/test/api.test.js`).

**How to check:** Assign both a Classroom Teacher and a Remedial Specialist to the same child, sign in as Parent → **Messages**, and confirm each appears as a separate conversation.

### Weakness 5 — Upcoming appointments / shared calendar
**Status: Resolved and tested.**
- Staff and admins open the calendar button in the header (`AppointmentsModal.tsx`) to book, move, or cancel appointments for children in scope, choosing a therapist/provider, start/end time, and location, with centre/organisation opening hours displayed.
- The server enforces child access, checks double-booking conflicts for both child and therapist, supports a therapist's own schedule view (`?mine=1`), notifies family and therapist on every book/move/cancel, and sends day-before reminders (`server/app.js`, `server/notify.js`).
- Parents view upcoming scheduled sessions under **Sessions** (`RealParent.tsx`) and cannot create or cancel bookings.
- *Scope note:* Recurring series bookings and attendance check-in are not yet implemented.

**How to check:** As staff, book a future session for a child, try booking an overlapping slot (conflict rejected), move/cancel it, and confirm the parent sees live updates under **Sessions** and receives notifications.

### Weakness 6 — Parent invoice visibility
**Status: Resolved and tested.**
- `GET /api/me/invoices` is parent-only and returns only `issued` and `paid` invoices for `req.user.childIds`.
- `RealSessions` (`RealParent.tsx`) displays issued/paid invoices for the selected child; drafts, void invoices, and other families' invoices are never exposed.
- Clinic settings (`server/settings.js`, `SettingsTab.tsx`, `CentersTab.tsx`) support configurable currency, VAT, invoice prefix, and payment terms.

**How to check:** As Admin under **Billing**, create a `draft` invoice and an `issued` invoice for a child. Sign in as that child's Parent → **Sessions**: confirm only the `issued` (or `paid`) invoice appears and the `draft` does not.

### Weakness 7 — Server notifications, Expo phone push, and quiet hours
**Status: Resolved in code and tested; final phone push verification requires an EAS build on a physical device.**
- `server/notify.js` creates bilingual (EN/AR) account notifications across every module (goals, sessions, home tasks, chats, shared medical records, supervision feedback, team requests, appointments, and issued invoices).
- `NotificationPrefs.tsx` replaces the old demo toggles in server mode, persisting per-account phone push on/off, language, and midnight-spanning quiet hours (with user time zone) via `GET/PUT /api/me/prefs`.
- `mobile/push.ts` registers the Expo push token on sign-in and removes it on sign-out.

**How to check:** Open **Settings** in server mode to toggle **Phone alerts** and **Quiet hours**, verify changes persist across reloads, and verify in-app bell alerts arrive when another role submits/approves a goal or books an appointment. **Before app-store release:** run `eas init` to set an EAS `projectId` in `app.json`, build a dev/preview binary, and verify background push delivery on a physical iPhone and Android device.

---

## 3. Verification record (28 December 2026)

- **`npm run test:unit`**: **30 passed, 0 failed** (admin/supervisor Arabic coverage, case queue, invoices, chat links, dictation, notification merge/push token handling, offline outbox, supervision rules, Arabic reports & templates, phone bridge).
- **`npm run lint` (`tsc --noEmit`)**: **Passed (0 errors)**.
- **`npm run test:server`**: **93 passed, 0 failed** across all 10 server test suites (`accounts`, `admin-guards`, `api`, `approved-work`, `database-down`, `family-view`, `no-centres`, `notify`, `owners-and-trail`, `signature`, `supervisor-protection`, `three-roles`).
- **`npm run build` & `npm run sync-web`**: **Passed** — web bundle (`dist/`) and mobile single-file WebView bundle (`mobile/webAppHtml.ts`) built and synced cleanly. *(Note: Vite emits a non-blocking large-chunk warning; code-splitting is a future performance optimization.)*

---

## 4. Server notification coverage (`server/notify.js`)

| Event | Who is notified |
|---|---|
| Goal submitted | Supervisor(s) of the child's centre |
| Goal approved / returned / rejected | Therapist of that discipline; on approval also the family |
| Goal mastered | Family and supervisor |
| Session saved | Family (score & optional family note only, never SOAP text); supervisor (to sign off) |
| Session signed off / changes / retrain | Therapist who ran it |
| Home task assigned / daily check-in / therapist reply | Family / therapist who assigned it |
| Family message / Therapist message | Only the therapist who owns that thread / the family |
| Colleague note (staff-only) | Child's clinical team, never the family |
| Medical record shared | Only the roles the parent shared it with |
| Supervision feedback | The therapist it is about |
| Team change request / admin answer | Centre admins / the supervisor who asked |
| Behavior plan shared, voice tip, classroom note | The family |
| Appointment booked / moved / cancelled / day-before reminder | Family and the therapist running it |
| Invoice issued | The family |
