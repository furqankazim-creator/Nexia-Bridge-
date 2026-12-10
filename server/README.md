# Nexia Bridge API

Express + MongoDB (Mongoose). Parents and clinicians sign in and share one child's record.

## Run it

```bash
npm install
npm run server          # http://localhost:4000
```

Use `npm run server:local` to run against the bundled development database even when
`MONGODB_URI` is set. With no `MONGODB_URI`, `npm run server` also uses this MongoDB 7
database (data in `server/.data/db`).
The live server starts with an empty child list on a new database. Add children in **Portals → Children** to generate family invite codes. Sample children are available in **Offline Demo**.

For Expo on a phone, connect the phone and development computer to the same Wi-Fi. Run
`HOST=0.0.0.0 npm run server` in one terminal and `npm start` in another. Expo rebuilds
its embedded app with the computer's current network address on startup. If the sign-up screen
still shows an old saved address, choose **Use default server address** and submit again.

Production: set `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET` (32+ random chars),
`STAFF_INVITE_CODE` and `CORS_ORIGIN`. Put it behind HTTPS.

## Accounts

* Staff (therapist, teacher, supervisor...) register with the **staff invite code**, then **wait for an administrator to approve them**
  and choose their children (Admin home or Portals).
* For browser setup on a fresh database, start the API on the server computer with
  `HOST=127.0.0.1 LOCAL_OWNER_SETUP=on npm run server` and open the web app on localhost.
  Set **Server address** to `http://127.0.0.1:4000` if needed. Choose **Supervisor or admin → Administrator → Create account**
  and enter the organisation name, email, and password. Then sign in. Disable `LOCAL_OWNER_SETUP` after setup.
* The server operator can also create the first owner with
  `npm run setup-admin -- owner@example.com "Owner Name"`. The command uses `MONGODB_URI`
  and prints a temporary password. For the bundled development database, start the API first
  and run the command with `MONGODB_URI=mongodb://127.0.0.1:27018/nexia`.
* Organisation administrators create centre owner logins under **Portals → Centre Admins → Add Centre Admin**.
  Add a second owner as a backup under **Portals → Super Admins → Add Super Admin**.
* Parents register with their **child's invite code** (staff can see the codes in the app:
  Family tab → Parent chat). A parent can only ever see that child.

## Email, passwords and sign-in safety

In **Staff approvals**, review the registration, choose a centre and child access, and approve it in one step.
When creating a staff login in Portals, share the temporary password privately or send a one-time setup link.
Every login created or reset in Portals (staff, centre administrators and parents) gets a temporary password
that must be replaced before the portal opens. Setup links are for staff only. They require real SMTP and
`STAFF_SETUP_URL` set to the HTTPS address of the web app. Links expire after 10 minutes, and an administrator
can send another from the staff account’s settings.

### Setting up email

1. Get SMTP details from an email provider. With Gmail: turn on 2-Step Verification and create an **App password**.
2. In `.env`, set the following (write `@` inside the user name as `%40`):

   ```
   SMTP_URL=smtps://you%40gmail.com:APP_PASSWORD@smtp.gmail.com:465
   MAIL_FROM=you@gmail.com
   EMAIL_VERIFICATION=off
   TWO_STEP=off
   ```

3. Run `npm run test-email -- you@example.com`, then restart the server. **Forgot your password?** now works.
4. Switch `EMAIL_VERIFICATION` and `TWO_STEP` on only when every account has a real address: an account with a
   made-up address (such as `@example.com`) cannot receive its code and cannot sign in.

| Setting | Meaning |
|---|---|
| `SMTP_URL`, `MAIL_FROM` | Outgoing email. Empty: development prints messages on the console, production has the three features below off. |
| `EMAIL_VERIFICATION` | `on` / `off`. New registrations confirm their address with a 6-digit code. |
| `TWO_STEP` | `off` / `staff` (all but parents) / `all`. An emailed code at every sign-in. |
| `HOST` | Listen address. Default `127.0.0.1` in development, `0.0.0.0` in production. |

With `SMTP_URL` set, verification is on and two-step is `staff` unless you say otherwise. Codes last 10 minutes and allow 5 tries.
**Forgot your password?** on the sign-in page emails a reset code. If nobody can get in (for example the only administrator),
run on the server: `npm run reset-password -- email@example.com` (add `--enable` for a switched-off or waiting account).

Several servers can share one database when it is a replica set (Atlas is): record changes are then ordered by a transaction.
The sign-in rate limits are counted per server.

## Arabic

The administrator screens take their Arabic wording from `src/i18n/adminAr.ts`, the supervisor screens from
`src/i18n/supervisorAr.ts`. Have a native speaker review both. `npm run test:unit` fails when one of these screens
gains a text with no Arabic. Text that people type, and the written report narrative, stay as written.

## What each role can do

| Data | Staff | Parent |
|---|---|---|
| ABC events | read / write | no access |
| Session plans | read / write | no access |
| BIP | read / write | read, only when not a draft |
| Reinforcers, targets, saved sessions | read / write | read |
| Home tasks | read / write | read; may only set `done`, `doneAt`, `parentNote` |
| Messages | read / write (create-only) | read family messages, write |
| Medical records | read only what the parent shared with their role | read, add, change, delete (parents only) |

Messages marked `audience: "staff"` (colleague-only) are never sent to parents.

## API

`POST /api/auth/register`, `POST /api/auth/login`, `GET /api/me`, `POST /api/me/children`,
`GET /api/sync?since=<seq>`,
`GET|PUT /api/me/notifications` (your own bell list), `PUT|DELETE /api/records/:col/:id`, `GET /api/health`.

Medical report files: `PUT /api/medical-files/:id?childId=&name=` (parent only; PDF, JPG, PNG or WebP up to 8 MB, content checked),
`GET /api/medical-files/:id` (the parent, or staff while a record shared with their role points to it; logged as `medical.view`),
`DELETE /api/medical-files/:id` (parent only, only if no record uses it). Administrators get neither records nor files.

## Tests

```bash
npm run test:server
```

## Administration

Administrators manage accounts, centres, cases and billing through `/api/admin/*`:
users (create, edit, role, centre, visibility scope, switch off), centres (special education, speech therapy, clinic),
children (create, reassign the team, transfer between centres, archive), invoices (draft → issued → paid / void),
the audit trail and the access table. An administrator with no centre covers the whole organisation; one with a
centre sees and changes that centre only. Staff only reach children of their own centre; archived cases are read-only.

## Supervision

Supervisors review goals and sessions, observe staff and publish reports. Their records are
ordinary synced collections with these rules (see `policy.js`):

| Collection | Who reads | Who writes | Notes |
|---|---|---|---|
| `observations`, `caseNotes` | clinical team | supervisors | Never sent to families or administrators. A therapist sees only observations about themselves and may mark them read |
| `teamRequests` | clinical team and administrators | supervisors; administrators may only change `status`, `adminNote` | A supervisor asks, the administrator answers |
| `templates` | clinical team | clinical team; approval by supervisors | Organisation-wide: `childId` is always `"org"` |
| `reports` | clinical team | supervisors | Organisation-wide, like templates |

Approved and signed work is protected:

* **Signed session:** a therapist can only mark the feedback as read.
* **Approved goal:** changing its name, domain, definition, starting score or criterion sends it back for approval (when goal approval is required). Progress can still be recorded. Only a supervisor deletes it.
* **Approved template:** only a supervisor changes or deletes it. Therapists and teachers read it under **Notes → Approved templates**.
* **Signed report:** nobody changes or deletes it. Write a new report instead.

Phone app: a web view cannot print or download, so the page hands PDFs and files (the report PDF, the supervision CSV, the SOAP note PDF) to the app (`src/utils/phoneBridge.ts`, handled in `App.tsx` with `expo-print` and `expo-sharing`), which opens the share sheet. In a browser nothing changes. This was tested with a simulated web view and type-checked, but **not yet on a real phone**.

Arabic: when a supervisor works in Arabic, the report narrative is written in Arabic, the starter templates load in Arabic and the goal bank fills the form in Arabic. The text is then saved as written, like anything the supervisor types.

Signatures and the supervision log:

* **Signatures are written by the server.** When a supervisor signs off or reviews a session, signs a report or records an observation, the server writes who did it, their **credential** (the title the administrator set in Portals, for example BCBA) and the time. The device cannot type in another name or an earlier date, and saving the same decision again keeps the first stamp.
* **Supervision hours:** the Staff tab compares each person's month with a target of 60 minutes, 2 contacts and 1 individual contact (`SUPERVISION_TARGET` in `src/utils/supervision.ts`). In the last ten days of the month, anyone behind is flagged. The month's log exports as CSV. These are defaults, not a legal rule: check them against your own board or employer.

What a parent receives (sync and data export):

* **Goals:** only approved ones, without the supervisor's review notes. The history keeps only the dates of approvals and edits.
* **Sessions:** the result figures only. No SOAP text, raw data, supervisor review or comments.

Limits that the administrator sets in Settings (`integrityMin`, `ioaMin`, `observationDays`, `stalledDays`) are part of the
organisation settings and are sent to every signed-in person with `GET /api/me`.

## Welcome email for new staff

When an administrator creates a staff account with "email a setup link" ticked (the default once `SMTP_URL` and `STAFF_SETUP_URL` are set), the person gets a bilingual (English and Arabic) welcome email: who added them, their role, centre and children, and a one-time link valid for 72 hours to choose their own password. The password itself is never emailed.

Gmail as the sender: turn on 2-step verification for the Google account, create an App password, then in `.env` set
`SMTP_URL=smtps://YOUR_ADDRESS%40gmail.com:APP_PASSWORD@smtp.gmail.com:465`, `MAIL_FROM="Nexia Bridge <YOUR_ADDRESS@gmail.com>"` and `STAFF_SETUP_URL=<the web app address>`. Restart the server.
