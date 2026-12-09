# ZAN CRM — Project Overview

ZAN CRM is the internal CRM of ZAN Services.
The team uses it to track sales from the first contact to the finished project.
It is one Next.js app. The same app serves the web UI and the API.
It runs on Vercel, on the Hobby plan.

Last updated 2026-12-09.

---

## 1. What the project does

1. A **lead** comes in from a Facebook ad, a Meta leads export, one of the two websites (zanservices.com, zanversetechnologies.com), the public booking page, or a staff member.
2. A manager **assigns** the lead to a BDE or a US Sales Agent.
3. Staff move the lead through a status pipeline. They log notes, calls, quotations and meetings on it.
4. When the deal is won, the lead is **converted** into a **client**.
5. The client gets one or more **projects**. Each project has its own status pipeline and timeline.
6. Every change is written to the **activity log**. The users who should know get an in-app **notification** and a **push notification**.

Other features:

- **Users and roles.** Admin and HR create staff accounts. Each user has one numeric role.
- **Regions.** Each record belongs to one region: IN, US or AE. Each user holds one or more regions. A user sees only the records in their regions. See `docs/region-rollout.md`.
- **Meetings.** Online meetings get a Google Meet link through Google Calendar. Changes to a meeting are synced to the Google event.
- **Time zones.** A meeting time is saved once, in UTC. Each person sees it in their own zone. The client's time is shown too. See `docs/time-zones.md`.
- **Public booking page** (`/book`). A visitor picks a free slot. The app creates a lead, a Meet event and a meeting.
- **Dashboard and stats.** Recent activity, side-panel counts, and a charts page.
- **Global search** across leads, clients, projects and meetings.
- **PWA.** The web UI can be installed on a phone.
- **Push notifications.** Firebase Cloud Messaging sends pushes to browsers and to the phone app.
- **Quotation email.** A quotation can be sent to the client from the sales mailbox.
- **Lead sources.** Cold-calling lists uploaded from Excel. Each row gets a person and a day. Good calls are converted to leads. See `docs/lead-sources.md`.
- **Ad tracking.** Bulk lead import from a Meta leads export. Each campaign, ad set, ad and lead form is saved once, and each lead points at the ad it came from. Every row needs a name, a valid phone and a valid email. See `docs/ad-tracking.md`.
- **Lead assignment.** A manager gives leads to a BDE, one at a time or up to 50 from one page. See `docs/lead-assignment.md`.
- **Email marketing.** Templates, audiences, contacts, campaigns, tracking, reports and a do-not-email list. See section 3.7.

---

## 2. Tech stack

| Area | Tools |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript (strict) |
| Styling | Tailwind CSS 4 |
| Database | MongoDB with Mongoose 9 |
| Auth | JWT (`jose`) in an httpOnly cookie, `bcryptjs` for passwords |
| Validation | zod |
| UI | lucide-react, clsx, sonner, framer-motion, dayjs, react-dropzone, country-flag-icons |
| Charts | chart.js with react-chartjs-2, recharts |
| Phone numbers | libphonenumber-js, react-phone-number-input |
| Excel | read-excel-file, write-excel-file (lead source uploads, lead imports and reports) |
| Email templates | mjml, grapesjs with grapesjs-mjml (the visual editor) |
| Push | firebase (browser), firebase-admin (server) |
| Integrations | ImageKit (files), Nodemailer (mail), Google Calendar (Meet links), Facebook Lead Ads, Firebase Cloud Messaging |
| Tests | `node --test` run through `tsx` |
| Hosting | Vercel, Hobby plan. `vercel.json` holds one cron job |

---

## 3. How it works

### 3.1 Request flow

Pages load all data in the browser. They call relative `/api/...` URLs with `fetch()`.
A typical page is a thin `page.tsx` that renders an `XClient.tsx` client component.

```
Browser page  ──fetch("/api/...") with the auth_token cookie──▶  src/app/api/.../route.ts
    1. requireAuth / requireRole    verify the JWT, load the user, check the role, set the region scope
    2. validate input
    3. check the record exists
    4. write through Mongoose       the audit plugin writes the activity log
    5. side effects                 notification, push, stats reset, calendar, mail (never break the action)
    6. respond                      { success, data } or { success: false, message }
```

### 3.2 Auth and access

- `POST /api/auth/login` sets the `auth_token` cookie. It is httpOnly, secure, sameSite lax, and lasts 7 days. The JWT holds `userId` and `role`.
- `requireAuth` returns 401 without a valid user, and 403 for a deactivated account. `requireRole` also returns 403 for a wrong role.
- `AuthContext` loads the user from `/api/auth/me`. `handleAuthError` sends the UI to login on 401 and shows `AccessDenied` on 403.
- `src/proxy.ts` guards the `/admin` pages only. It redirects anonymous users to login and wrong roles to `/unauthorized`. API routes must check auth themselves.
- The newer modules keep their role lists in one file each: `leadSourceRoles.ts`, `adTrackingRoles.ts`, `emailRoles.ts`, `leadAssignRoles.ts` and `meetingRoles.ts` in `src/constants`. The API routes, `proxy.ts` and the buttons all read the same list. To change who can do something, edit only that file.

### 3.3 Numeric codes

Every status, type and role is a number in `src/constants`. Labels and colors live in a `*_META` map. The database stores only the numbers. Codes step by 10 so new values fit between old ones.

| Constant | Values |
|---|---|
| `LEAD_STATUS` | NEW 10, CONTACTED 20, MEETING 30, DISCUSSION 40, NEGOTIATION 50, CONVERTED 60, LOST 70 |
| `LEAD_SOURCE_STATUS` | NEW 10, NOT_REACHED 20, CALL_BACK 30, INTERESTED 40, NOT_INTERESTED 50, CONVERTED 70. No pipeline order. 60 was WRONG_NUMBER, now part of NOT_INTERESTED. Do not reuse it. |
| `CLIENT_STATUS` | ACTIVE 1, INACTIVE 2, ON_HOLD 3, COMPLETED 4 |
| `PROJECT_STATUS` | DISCUSSION 110 … CLOSED 180 (8 steps) |
| `ENTITY_TYPE` | LEAD 0, CLIENT 1, PROJECT 2, USER 3, INTERACTION 4, MEETING 5, DOCUMENT 6, CALL 7, QUOTATION 8, LEAD_SOURCE 9, LEAD_SOURCE_UPLOAD 10, email 11–18, LEAD_IMPORT 19 |
| `INTERACTION_TYPE` | Meetings 2010–2050, NOTE 2110, CALL 2210, DOCUMENT 2310, QUOTATION 2410, STATUS_CHANGED 2510 |
| `EVENT_TYPE` | Lead 1000–1040 (1030 is a bulk import, 1040 is an assignment), Client 1100–1110, Project 1200–1210, INTERACTION_CREATED 1500, plus every interaction code |
| `PUSH_CHANNEL` | CALLBACKS 10, MEETINGS 20, NEW_LEADS 30, NEW_RECORDS 40, QUOTATIONS 50, STAGE_CHANGES 60, NOTES 70, LOGGED_CALLS 80, DOCUMENTS 90, GENERAL 100. Each is an Android notification channel. Never change or reuse one |
| `PUSH_PLATFORM` | WEB 10, ANDROID 20, IOS 30 |
| Roles | Admin 10, Operations Manager 15, HR 20, Project Manager 30, Developers 40, 42, 45, Digital Marketer 50, BDE 60, US Sales Agent 65, US Leads Manager 69, Accountant 70, Technical Support 80, System 90 |

### 3.4 Data model

All models are in `src/models`. Users, leads, clients and projects use soft delete (`deletedAt`). A pre-find hook hides deleted rows.
Lead, Client, Project, Interaction, Meeting, Call, Quotation, Document and User are region scoped. Each row has a `region`. A user has `regions`.

| Model | Purpose |
|---|---|
| `User` | Staff account with role, `regions`, active flag, avatar and `timeZone` |
| `Lead` | Prospect with a status and a region. `phone` is unique, deleted leads included. `assignedTo`, `assignedAt` and `assignedBy` say who works it |
| `Client` | Created when a lead is converted |
| `Project` | Belongs to a client. Has a status, service type and budget |
| `Interaction` | One timeline entry on a lead, client or project |
| `Meeting` | Saved in UTC, with the client's `timeZone`. `external` holds the Google event id and the last sync result |
| `Call`, `Quotation`, `Document` | Detail records behind timeline entries |
| `Notification` | One row per recipient, with `seenAt` and `readAt` |
| `PushDevice` | One row per browser or phone app install that gets push. Keyed by the Firebase Installation ID |
| `ActivityLog` | `oldData` and `newData` for every audited write |
| `StatsSnapshot` | Cached counts for the side panel |
| `IntegrationReceipt` | One row per website request. A retry with the same id gets the first answer, not a second lead. Rows expire after 30 days |
| `LeadSource` | One row of a cold-calling sheet, with a person, a day, a callback time and a timeline. Kept apart from `Lead` |
| `LeadSourceUpload` | One uploaded sheet, with a copy of every row and its result for the report |
| `AdCampaign`, `AdSet`, `Ad`, `LeadForm` | One row per platform id. Campaign ← Ad set ← Ad → Lead form. A lead points at its most specific one |
| `LeadImport` | One imported sheet of leads, with its report and the lead counts by campaign, ad set, ad and form |
| `Email*`, `CampaignRecipient` | Email marketing: campaigns, templates and their versions, audiences, contacts, images, sender identities, the do-not-email list, delivery attempts, tracking events, locks and rate counters. See `docs/EMAIL_MARKETING_DATABASE_SCHEMA.md` |

### 3.5 Cross-cutting systems

- **Activity log** (`src/lib/activity-log`). `requireAuth` stores the user id in AsyncLocalStorage. A Mongoose plugin reads it on each write and saves an `ActivityLog` row.
- **Region scope** (`src/lib/region-scope`). `requireAuth` also stores the user's regions. A Mongoose plugin adds the region filter to every query, so routes do not mention regions. A new record takes its region from the route, then the parent record, then the user when they hold one region. With no region in context, a query matches nothing. Admin and HR administer users in every region.
- **Notifications** (`src/lib/notifications`). `emitNotification` picks recipients by role from `NOTIFICATION_RULES` and renders the message. It saves one row per recipient. The UI polls `/api/notifications`. The push channel then sends the same message to each recipient's devices. The email and SMS channels exist but only log a line.
- **Push** (`src/lib/firebase`, `src/lib/notifications/sendPush.ts`). The browser registers at `/api/notifications/devices`. Messages are data-only. The service worker at `/firebase-messaging-sw.js` builds the notification. `pushChannels.ts` maps each event to a channel. Logout stops push on that browser.
- **Time zones** (`src/lib/time`). Helpers always take the zone to use. The browser sends its zone in the `tz` cookie and saves it through `/api/auth/timezone`. The phone app sends an `X-Time-Zone` header.
- **Stats** (`src/lib/stats`). `/stats` returns a cached snapshot. A plugin on Lead, Client, Project and Meeting deletes the cache after each write.
- **Phone and region config** (`src/lib/phone.ts`, `src/lib/region.ts`). New numbers are saved in E.164 format. `region.ts` lists the regions, with a phone country and a time zone each.
- **Mail** (`src/lib/mail`). Two mailboxes. HR sends user mail. Sales sends quotations and campaigns. `accounts.ts` says which job uses which.
- **Files.** Avatars and quotations go to ImageKit. Call recordings are saved to local disk under `public/uploads/calls`.

### 3.6 Lead intake from outside

| Source | Endpoint | Protection |
|---|---|---|
| The two websites | `POST /api/integrations/leads` and `/newsletter` | A Bearer key per website, server to server only, rate limit, a receipt per request id. See `docs/website-integrations.md` |
| Facebook Lead Ads | `/api/webhooks/facebook/leads` | Verify token, request signature, idempotent |
| Booking page | `/api/public/booking` and `/slots` | Honeypot, live slot re-check, rate limit |
| Meta leads export | Ad tracking import page | Staff only. Name, phone and email required per row |

The booking flow checks the slot and finds or creates the lead. It creates the Meet event, saves the meeting, and sends a notification. If saving fails, it deletes the calendar event.
Leads that arrive by themselves are written as the system user (role 90), whose id is `ZANSERVICES_USER_ID`.

### 3.7 Email marketing

The code is in `src/lib/email`. The pages are under `/admin/operations/email`. The full-screen template editor is at `/admin/email-studio/[templateId]`, outside the operations layout.

1. A person writes an MJML **template** in the visual editor, or imports an MJML file. Each save keeps a version. An old version can be put back.
2. A person builds an **audience** from rules over contacts. A campaign's audience is held to the campaign's region.
3. A **campaign** joins a template, an audience and a sender identity. It can be sent now or scheduled.
4. "Send now" runs the dispatcher at once. Scheduled campaigns need the scheduler, which calls `/api/jobs/email/dispatch`. The dispatcher wakes a worker at `/api/jobs/email/work` with a plain HTTP call. There is no queue service. MongoDB holds all state, so a dead worker's job is picked up on the next run.
5. Mail goes out through the sales mailbox (`SALES_SMTP_*`). Opens, clicks and unsubscribes come back through `/api/e/o`, `/api/e/c` and `/api/e/u`. Provider bounces come to `/api/e/webhook/[provider]`.

Safety controls: a kill switch on the settings screen stops all sending in a region. There is a daily send cap. A campaign halts on a login failure or too many bounces. The send rate and caps are constants in `src/lib/email/config/deliveryConfig.ts`.

Roles (`src/constants/emailRoles.ts`):

| List | Roles | What it allows |
|---|---|---|
| ADMIN | 10, 15 | Settings: sender identities and the kill switch |
| MANAGE | 10, 15, 45, 50 | Delete things, add to the do-not-email list |
| SEND | 10, 15, 45, 50, 60 | Schedule, send, pause, resume, cancel, archive |
| AUTHOR | 10, 15, 45, 50, 60 | Create and edit drafts, templates, audiences, contacts, images |
| VIEW | 10, 15, 45, 50, 60, 65, 69, 70 | Read campaigns, reports and delivery activity |

How to run it day to day is in `docs/email-marketing-operations.md`. The scheduler options are in `docs/EMAIL_MARKETING_SCHEDULING.md`. The design choices are in `docs/EMAIL_MARKETING_DECISIONS.md`.

### 3.8 Lead assignment

The code is in `src/lib/leads/assign.ts`. Role lists are in `src/constants/leadAssignRoles.ts`.

- Assigners: 10, 15, 45, 50, 69. They use the **Assign leads** page or the button on a lead page.
- Assignees: 60 BDE and 65 US Sales Agent. Their leads list has a **My leads** button.
- A manager only assigns leads in their own regions, to people who hold every region of those leads.
- One request takes up to 200 leads. There is no unassign, only reassign.
- One notification per assignment (event 1040), never one per lead. The new person and the previous people also get it.

---

## 4. API response structure

**Success**

```json
{ "success": true, "data": { } }
```

**Paginated list.** It reads `?page=` and `?limit=`. The defaults are 1 and 10.

```json
{
    "success": true,
    "data": [ ],
    "pagination": { "page": 2, "limit": 10, "total": 57, "pages": 6 }
}
```

**Notifications feed.** It uses a cursor.

```json
{ "success": true, "data": [ ], "unseen": 3, "unread": 5, "total": 42, "nextCursor": "66f0c2..." }
```

**Error**

```json
{ "success": false, "message": "Human-readable reason", "field": "phone" }
```

`field` is optional. Forms use it to mark the input.

Status codes: 400 bad input, 401 not signed in, 403 no access, 404 not found, 409 duplicate, 413 or 415 bad file, 429 rate limited, 500 server error, 503 a required setting is missing.

### Endpoints

All admin routes are under `/api/admin/operations`.

| Area | Routes |
|---|---|
| Auth | `/api/auth/login`, `logout`, `me`, `profile`, `profile/avatar`, `profile/password`, `region`, `timezone` |
| Leads | `leads`, `leads/[id]`, `/status`, `/convert`, `/client`, `/interactions`, `/meetings`, `leads/assign`, `leads/assignees` |
| Clients | `clients`, `clients/[id]`, `/status`, `/projects`, `/interactions` |
| Projects | `projects`, `projects/[id]`, `/status`, `/interactions` |
| Timeline | `interactions`, `interactions/[id]`, `notes`, `calls`, `quotations`, `quotations/[id]/send` |
| Meetings | `meetings`, `meetings/[id]`, `/status`, `/reschedule`, `/google-sync` |
| Users | `users`, `users/[id]`, `users/picker` |
| Lead sources | `lead-sources`, `/[id]`, `/status`, `/notes`, `/callback`, `/convert`, `bulk`, `assignees`, `columns`, `template`, `uploads`, `uploads/[id]`, `/download` |
| Ad tracking | `ad-tracking/imports`, `imports/[id]`, `/download`, `template`, `overview`, `[kind]`, `[kind]/[id]`, `/leads` |
| Email marketing | `email/overview`, `campaigns`, `campaigns/[id]`, `/action`, `/report`, `/export`, `campaigns/choices`, `templates`, `templates/[id]`, `/versions`, `templates/compile`, `audiences`, `audiences/[id]`, `audiences/options`, `audiences/preview`, `contacts`, `contacts/import`, `assets`, `suppression`, `reports`, `activity`, `settings`, `settings/identities`, `settings/test` |
| Dashboard | `/` (feed), `stats`, `overall-stats`, `search`, `activity-logs`, `/meta`, `/heatmap` |
| Notifications | `/api/notifications`, `seen`, `read-all`, `[id]/read`, `devices`, `devices/test` |
| Email jobs | `/api/jobs/email/dispatch`, `/api/jobs/email/work`. Need `x-job-secret` or Vercel's `CRON_SECRET` |
| Email tracking | `/api/e/o/[token]` (open), `/api/e/c/[token]` (click), `/api/e/u/[token]` (unsubscribe), `/api/e/webhook/[provider]` |
| Public | `/api/public/booking`, `/api/public/booking/slots`, `/api/webhooks/facebook/leads` |
| Website integrations | `/api/integrations/leads`, `/api/integrations/newsletter` |

---

## 5. Pages

| URL | Content |
|---|---|
| `/` and `/book` | Landing page and public booking page |
| `/e/u/[token]` | Public unsubscribe page for email campaigns |
| `/admin/authentication/login`, `/unauthorized` | Login and no-access pages |
| `/admin/operations` | Dashboard |
| `/admin/operations/leads`, `clients`, `projects` | List, create, detail with timeline, edit. Leads also have convert. |
| `/admin/operations/leads/assign` | Assign leads: tick leads, pick a person |
| `/admin/operations/meetings`, `notifications`, `overall-stats` | Meeting list, notification feed, charts |
| `/admin/operations/users`, `profile`, `activity-logs` | User admin, own profile, audit log |
| `/admin/operations/lead-sources`, `/upload`, `/uploads` | Cold-calling list by day and person, sheet upload, upload reports |
| `/admin/operations/ad-tracking`, `/import`, `/imports`, `/campaigns`, `/ad-sets`, `/ads`, `/forms` | Lead import, import reports, and lead counts per campaign, ad set, ad and form |
| `/admin/operations/email`, `/campaigns`, `/campaigns/new`, `/campaigns/[campaignId]`, `/report`, `/templates`, `/audiences`, `/contacts`, `/suppression`, `/reports`, `/activity`, `/settings` | Email marketing |
| `/admin/email-studio/[templateId]` | Full-screen MJML template editor |

`admin/operations/layout.tsx` wraps every CRM page. It holds the sidebar, search bar, notification bell, region indicator, side panels and mobile nav.
List state lives in the URL (`?page=`, `?search=`, filters). A reload or a shared link opens the same view.

---

## 6. Setup

Copy `env.example` to `.env.local`. The groups are MongoDB, `JWT_SECRET`, Meta, Google Ads, Google Calendar, ImageKit, the two SMTP mailboxes, the system user, the website integrations, the region, Firebase and email marketing.
There are two SMTP accounts: `HR_SMTP_*` for the user module, `SALES_SMTP_*` for campaigns and quotations. See `src/lib/mail/accounts.ts`.
Email marketing needs `EMAIL_TRACKING_SECRET`, `EMAIL_JOB_SECRET`, `EMAIL_PUBLIC_ORIGIN`, `EMAIL_QUEUE_ADAPTER` and `EMAIL_WEBHOOK_SECRET`. Set `CRON_SECRET` on Vercel so the cron job is let in.
`NEXT_PUBLIC_*` values are read at build time. Rebuild after changing them.
Some variables the code reads are not in `env.example`. See known issue 8.

```bash
npm run dev
```

```bash
npm run build
```

```bash
npm test
```

```bash
npm run db:indexes
```

Run `npm run db:indexes` after each deploy that adds an index. Lead assignment added one.
`npm run test:email` runs only the email tests. `npm run email:simulate` runs a campaign against a test database.

Without the Google Calendar variables, staff meetings are saved without a Meet link. The booking endpoint returns 503.
Without `EMAIL_JOB_SECRET`, the email job routes return 503.
Push needs Node 22 or later on the host, because of firebase-admin 14.

---

## 7. Directory structure

```
zan-workspace/
├── docs/                   Design notes and module guides: activity log, search, RBAC plan, regions,
│                           time zones, lead sources, ad tracking, lead assignment, website
│                           integrations, email marketing, navigation, phone app patches
├── public/                 Logos, PWA icons, sw.js, offline.html, uploads/calls
├── env.example
├── vercel.json             The daily cron for the email dispatcher
├── next.config.ts          Allows ImageKit images
├── package.json
└── src/
    ├── proxy.ts            Page guard for /admin
    ├── app/
    │   ├── layout.tsx      Root layout: AuthProvider, ImageKitProvider, Toaster
    │   ├── page.tsx        Landing page
    │   ├── manifest.ts     PWA manifest
    │   ├── sw-register.tsx Registers the offline service worker
    │   ├── firebase-messaging-sw.js/  The push service worker, served from a route
    │   ├── book/           Public booking page
    │   ├── e/u/            Public unsubscribe page
    │   ├── admin/
    │   │   ├── authentication/   login, unauthorized
    │   │   ├── email-studio/     Full-screen template editor
    │   │   └── operations/       layout.tsx, dashboard, and one folder per module
    │   │       └── leads | clients | projects | meetings | users | profile
    │   │           notifications | overall-stats | activity-logs
    │   │           lead-sources | ad-tracking | email
    │   └── api/
    │       ├── auth/             login, logout, me, profile, region, timezone
    │       ├── admin/operations/ one folder per module, same names as the pages
    │       ├── notifications/    feed and push devices
    │       ├── integrations/     website leads and newsletter
    │       ├── jobs/email/       dispatcher and worker
    │       ├── e/                email tracking, unsubscribe, provider webhook
    │       ├── public/           booking
    │       └── webhooks/facebook/
    ├── components/
    │   ├── admin/operations/     Cards, forms, details, timeline, filters, skeletons, nav, lead-assign
    │   ├── admin/email/          Email marketing UI
    │   └── phone/                Phone input and display
    ├── constants/          Numeric codes, *_META maps and role lists
    ├── config/             Sheet column maps and older UI config
    ├── contexts/           AuthContext, RegionContext, StatusContext
    ├── hooks/              usePagination, useSearch
    ├── lib/
    │   ├── auth/           requireAuth, requireRole, verifyToken, handleAuthError
    │   ├── activity-log/   Audit plugin and audited write helpers
    │   ├── region-scope/   Region filter plugin, write region, region grants
    │   ├── notifications/  emit, recipients, render, dispatch, channels, push
    │   ├── firebase/       Firebase browser and admin clients
    │   ├── stats/          Stats computing and cache reset
    │   ├── google/calendar/  Calendar client and Meet events
    │   ├── time/           Time zone helpers
    │   ├── meetings/, booking/  Meeting links, booking rules and free slots
    │   ├── email/          Email marketing: templates, audiences, campaigns, delivery, jobs, tracking, reports
    │   ├── mail/           The two mailboxes and sendMail
    │   ├── leads/          Lead assignment, phone lookup
    │   ├── lead-sources/, ad-tracking/  Cold-calling lists and lead imports
    │   ├── integrations/   Website intake: keys, contract, receipts
    │   ├── security/       Rate limit, client IP
    │   ├── webhooks/facebook/  Signature check, lead fetch
    │   ├── db/             dbConnect
    │   ├── imagekit/, templates/, search/, urls/
    │   ├── phone.ts        Phone validation, client-safe
    │   └── region.ts       Region config, client-safe
    ├── models/             Mongoose schemas
    ├── types/              API types, one file per entity
    ├── services/           Registration mail, quotation mail
    ├── scripts/            ensure-indexes, region backfill and migration, email simulator, test scripts
    └── utils/
```

Unit tests sit next to the code as `*.test.ts`.

---

## 8. Known issues

1. **Seeder route without auth.** `GET /api/admin/operations/seeder` has no auth check and rewrites data on every project. `proxy.ts` does not cover `/api`.
2. **Error key is not consistent.** `calls`, `notes`, `quotations` and the dashboard feed return `error` instead of `message`. Some `meetings` errors return both.
3. **Raw role numbers** in `proxy.ts` for users, leads, clients and projects. The newer modules use the role files in `src/constants`. `docs/rbac-architecture.md` has the planned fix.
4. **Call recordings on local disk.** On serverless hosting they are lost after each deploy.
5. **`npm run seed` fails.** `src/scripts/seed.ts` does not exist.
6. **Rate limit is per process.** Each server instance keeps its own counters.
7. **File names with spaces.** `Leadsovertimecard .tsx`, `TemporalBadge .tsx`, `LeadsMonthlyChart .tsx`.
8. **`env.example` does not match the code.**
    - The Facebook webhook reads `FACEBOOK_VERIFY_TOKEN`, `FACEBOOK_APP_SECRET` and `FACEBOOK_PAGE_ACCESS_TOKEN`. `env.example` lists `META_*` names instead.
    - No code reads the `GOOGLE_ADS_*` values.
    - `APP_LOGIN_URL` and `CRON_SECRET` are read but are not in `env.example`.
9. **Scheduled campaigns can wait up to a day.** `vercel.json` runs the email dispatcher once a day, the most the Hobby plan allows for cron. For a send within about 30 minutes, set up a Vercel Schedule or an outside pinger. See `docs/EMAIL_MARKETING_SCHEDULING.md`. "Send now" does not need it.
10. **Old meeting times are wrong.** Meetings saved from the web form before 2026-11-19 are late by the creator's UTC offset. Rescheduling a meeting fixes it and moves the Google event.
11. **Gmail reports no deliveries or bounces.** With Gmail SMTP, the delivered and bounced counts stay at zero. The reports say so.
