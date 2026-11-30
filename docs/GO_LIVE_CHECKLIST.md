# Go-live checklist

Done in code (see `server/`): security headers (helmet), CORS locked in production, rate limits on sign-in and
joining by code, 12-round password hashing, invite codes kept off the console in production, a health check that
reports database status, parent data export (`GET /api/me/export`) and account deletion (`DELETE /api/me`),
crash handlers, and tests for all of it (`npm run test:server`).

The items below need a person or an account that code cannot create.

## 1. Hosting (do first)
- [ ] Managed MongoDB (e.g. Atlas) with **automatic backups** and point-in-time restore. Set `MONGODB_URI`.
- [ ] Host the API (Render / Fly / Railway / a VPS) with `NODE_ENV=production`, `JWT_SECRET` (32+ chars,
      `openssl rand -hex 32`), `STAFF_INVITE_CODE`, `CORS_ORIGIN` (your web address),
      `TRUST_PROXY=1` behind a proxy. The server refuses to start if any are missing.
- [ ] Email: set `SMTP_URL` and `MAIL_FROM` with a real provider and send yourself a reset code. Without it, email
      verification, two-step sign-in and "Forgot password" are off.
- [ ] Create the first administrator yourself, straight after deploying.
- [ ] HTTPS only (the host usually provides it). Point the host health check at `/api/health`.
- [ ] Build the web app with `VITE_API_URL=https://your-api` and serve it over HTTPS.
- [ ] **Practise a restore** from a backup once, before real data goes in.
- [ ] Error monitoring (Sentry) and an uptime monitor on `/api/health`, alerts to a real phone/email.

## 2. Privacy and law (children's health data)
- [ ] Decide the governing regime with a lawyer (Saudi PDPL, GDPR, HIPAA, ... depending on where families live
      and where data is stored) and host the database in an allowed region.
- [ ] Privacy policy, terms of use, and a consent form parents accept at sign-up. Have a lawyer write these.
- [ ] Name a person responsible for data requests. Export is in Settings. Delete exists on the API only: add a
      button, or handle requests by hand at first.
- [ ] Decide retention: how long closed cases and the audit log are kept.

## 3. Security review
- [ ] Independent penetration test, focused on role access (parent vs therapist vs admin) and file upload.
- [ ] Rotate the staff code after the pilot starts (Admin > Settings). Never reuse dev codes.
- [ ] Keep `npm audit` clean; update dependencies monthly.
- [ ] Known trade-offs to accept or change: sessions last 30 days (a password change or switching the account off
      ends them); two-step codes go by email, not an authenticator app.

## 4. Quality
- [ ] Try the mobile app on real iOS and Android phones (voice notes, notifications, offline sync).
- [ ] Add browser end-to-end tests (Playwright) for sign-up, sign-in, messaging and a home task.
- [ ] Run a **closed pilot**: one centre, a handful of consenting families, 2 to 4 weeks. Fix what they hit.

- [ ] Add the real children in Admin: production no longer creates sample children.

## 5. Launch day
- [ ] Final backup, production env vars checked, admin account created, invite codes handed over securely.
- [ ] Someone watching alerts for the first week, and a way for users to report problems.
