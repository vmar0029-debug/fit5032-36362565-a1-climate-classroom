# Climate Classroom

A free library of climate teaching activities for an environmental education not for profit. Educators share activities, community learners use and rate them, and program coordinators run the site.

**Live site:** https://climate-classroom-b5c96.web.app
**Open data API:** https://climate-classroom-b5c96.web.app/api

FIT5032 Internet Applications Development, A3 (Business Requirements D, E and F).
Venkata Anirudh Kumar Maringanti, 36362565.

## Built with

| Layer | Technology |
| --- | --- |
| Front end | Vue 3 (Composition API, `<script setup>`), Vue Router 4, Vite 6 |
| Sign in | Firebase Authentication (email and password, Google) |
| Database | Cloud Firestore with security rules |
| Server | Firebase Cloud Functions, 2nd gen, Node 22, region australia-southeast1 |
| Email | SendGrid (PDF attachments and topic alerts) |
| GenAI | Google Gemini API, called from a Cloud Function |
| Maps | Mapbox GL JS, Geocoding v6 and Directions v5 |
| Export | jsPDF with autotable, hand built CSV |
| Hosting | Firebase Hosting |

## Roles

| Role | Can do |
| --- | --- |
| Guest | Welcome page, newest titles, Open data API page |
| Community learner | Browse, rate (and edit or delete own rating), save for later, plan visits, follow topics for email alerts, email a resource PDF to themselves |
| Educator | Everything a learner does except topic alerts, plus share resources and Draft with Gemini. Cannot rate their own resource |
| Program coordinator | Admin dashboard, delete resources and ratings, change roles, delete accounts, see all trips, email a resource PDF to anyone, email log. Does not rate |

## Business requirements

| BR | How it is met | Main files |
| --- | --- | --- |
| D.1 External authentication | Firebase Auth with email and password, Google sign in, password reset. Profile and role kept in the Firestore `users` collection. A first time Google user picks learner or educator on a one time choose role page | `src/composables/useAuth.js`, `src/views/LoginView.vue`, `src/views/RegisterView.vue`, `src/views/ChooseRoleView.vue` |
| D.2 Email with attachment | The `emailResourcePdf` Cloud Function builds a one page PDF with pdfkit and sends it through SendGrid as an attachment. Anyone signed in can send it to themselves; coordinators can send it to any address from Admin | `functions/index.js`, `functions/lib/pdf.js`, `functions/lib/resourceMail.js` |
| D.3 Interactive tables | One reusable `DataTable` drives five Admin tables: sort, global search, search per column, 10 rows per page | `src/components/DataTable.vue`, `src/views/AdminView.vue` |
| D.4 Deployment | Firebase Hosting, with `/api` routed to a Cloud Function | `firebase.json` |
| E.1 Cloud Functions | Six functions: `syncPublicTitle`, `notifySubscribers`, `emailResourcePdf`, `suggestLesson`, `deleteAccount`, `api` | `functions/` |
| E.2 Geo location | Excursions page: venue finder (your location or address search, distance sorting, radius and type filters) and directions (walking, cycling, driving with steps). Routes can be saved as trips | `src/views/VenuesView.vue`, `src/components/VenueMap.vue`, `src/services/geo.js` |
| E.3 Accessibility | WCAG 2.1 AA. axe-core scan of every page and role finds 0 problems. Skip link, keyboard Admin tabs, focus management, labelled forms, contrast at least 4.5:1, reduced motion | `src/assets/main.css`, `src/App.vue` |
| E.4 Export | CSV (with formula injection defence) and PDF on every Admin table | `src/services/exporting.js`, `src/components/ExportButtons.vue` |
| F.1 Interactive charts | Live SVG bar charts from Firestore with hover values and a table view | `src/components/BarChart.vue` |
| F.1 REST API | Read only JSON routes at `/api`: resources, one resource, topics, venues. Docs and a Try it console at `/#/developers` | `functions/lib/api.js`, `src/views/DevelopersView.vue` |
| F.1 GenAI | Draft with Gemini suggests a summary and three discussion questions for a new resource | `functions/lib/gemini.js`, `src/components/ContributeForm.vue` |
| F.1 Bulk email | Learners follow topics; each new resource is emailed to every subscribed learner | `functions/lib/alerts.js`, `src/views/DashboardView.vue` |

## Project structure

```
index.html                 the one HTML page
src/
  main.js                  starts Vue
  App.vue                  page shell, data loading, focus after navigation
  router/index.js          routes and access rules
  assets/main.css          design tokens and global styles
  services/                plain helpers: firebase, cloud functions, security, export, maps
  composables/             shared state: auth, library, ratings, saves, trips, locations
  components/              nav, table, chart, export buttons, form, map, search, cards
  views/                   one file per page
functions/
  index.js                 the six Cloud Functions
  lib/                     pure helpers: alerts, PDF, PDF email, quotas, API, Gemini
  test/                    unit and handler tests
firestore.rules            server side permissions
firebase.json              Hosting, /api route, functions, headers
scripts/seed.js            demo accounts and data
public/data/               seed data: resources, ratings, venues
```

## Running it locally

You need Node 22 and a Firebase project on the Blaze plan.

1. Install the dependencies:

   ```bash
   npm install
   cd functions && npm install && cd ..
   ```

2. Copy `.env.example` to `.env` and fill in the Firebase web config and a Mapbox public token.

3. Start the dev server:

   ```bash
   npm run dev        # http://localhost:5173
   ```

Other scripts: `npm run build` (production build into `dist/`) and `npm run preview` (serve that build).

## Cloud Functions setup

Secrets are kept in Google Secret Manager, never in the code or in `.env`:

```bash
npx firebase functions:secrets:set SENDGRID_API_KEY
npx firebase functions:secrets:set GEMINI_API_KEY
```

Plain settings go in `functions/.env` (gitignored):

```
SENDGRID_FROM_EMAIL=a sender verified in SendGrid
SENDGRID_FROM_NAME="Climate Classroom"
GEMINI_MODEL=gemini-3.8-flash
```

Run the function tests:

```bash
cd functions && npm test
```

## Deploying

```bash
npm run build
npx firebase deploy        # rules, functions and hosting
```

## Demo data

`scripts/seed.js` creates demo accounts, resources, ratings, venues and the guest title list. It uses the Admin SDK with a service account key (gitignored):

```bash
GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/seed.js
```

| Role | Email | Password |
| --- | --- | --- |
| Program coordinator | coordinator@climateclassroom.org | Coordinator1 |
| Educator | educator@climateclassroom.org | Educator1 |
| Community learner | learner@climateclassroom.org | Learner1 |

## Security notes

- Every permission checked in the browser is checked again in `firestore.rules`, because browser code can be changed.
- Text is cleaned before it is saved, and Vue escapes everything it shows (no `v-html`).
- The Firebase web config and the Mapbox `pk.` token are public by design. The SendGrid and Gemini keys exist only in Secret Manager.
- `.env`, `functions/.env` and `service-account.json` are gitignored.
