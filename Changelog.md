Change Log
All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog and this project adheres to Semantic Versioning.
Newest version first.

[0.7.0] - 2026-12-11
Varsity Mulching branding and code cleanup
Added
- Customer assistant answers from a verified company FAQ (in `cloud/main.js`) and says so when a
  question isn't covered, instead of guessing
- Test for the customer dashboard's "Scheduled for the week of …" jobs
- `scripts/copy-week.mjs` copies a week's jobs and crew roster to another week, to replay a real
  Jobber week as an upcoming one for a demo
Changed
- Varsity look across the app, from the Varsity Mulching logo: Graduate (collegiate slab) for
  headings and big numbers, Inter for body text, the logo's blue, yellow and navy
- Colours and type sizes are CSS variables at the top of `src/styles.css` (6 sizes instead of 27,
  one palette instead of about 65 hard-coded colours); numbers line up in tables and stats
- Fonts are actually loaded now (Google Fonts link in `index.html`)
- Text boxes, selects and textareas share one style
- Employee pages share their title bar, week picker and loading/error messages through `EmployeeLayout`
- Shared helpers replace repeated code: `crewLeads` / `crewDayFor` (`src/Scheduling/crew.js`),
  `draggedJobId` (`scheduleUi.jsx`), `serviceSummary` (`cloud/main.js`)
- Comments added to the employee pages and Cloud Code explaining why things work the way they do
- Jobber import sets the recommended team size from mulch yards instead of the quote's crew size
Removed
- Unused early components (`About`, `CustomerForm`, `MainList`) and `createCustomer`: customers no
  longer create their own Customer records
- Leftovers from the original project template: an empty root `styles.css`, Create React App's
  `public/index.html`, and the unused `webpack` and `loader-utils` dev dependencies
Fixed
- `npm test`: the customer lookup tests' fake Parse query was missing `greaterThanOrEqualTo`,
  which the week-planned jobs lookup uses

[0.6.0] - 2026-12-08
Real weeks from Jobber, editable job details and a labor model
Added
- `scripts/jobber_export.py` exports a week of jobs from the Jobber quoting app (read-only)
- `scripts/import-week.mjs` geocodes addresses (Google) and loads jobs, customers and the week's
  crew roster into Back4App; re-runs keep fields edited in the app
- Job editor on the Jobs and Schedule pages: mulch, debris, man-hours, team size, level, GM,
  equipment (including adding new equipment) and customer blackout windows
- Weekend columns appear when a crew works Saturday or Sunday
- Labor model: paid time from leaving the shop to returning, 45 min lead shop prep, 10 h lead
  days, 4 days per lead, 40 h weekly target and 45 h hard limit. The solver minimises paid hours
  and solves in two passes (fit the work, then cut labor)
- Paid-hours panel and clock-in/clock-out times on the schedule
- `scripts/solve-week.mjs` solves a week from the command line and prints everyone's hours
- Customer dashboard shows jobs planned for a week but not yet finalized ("Scheduled for the week
  of …"), with a note that the customer will be notified when the appointment is finalized
Changed
- `Customer` class is employee-only (anyone may still create one); the portal reads it through Cloud Code
- `node_modules` is no longer tracked in git: run `npm install` after pulling

[0.5.0] - 2026-12-06
Customer landscaping assistant
Added
- Help chat on the customer dashboard backed by the authenticated `askCustomerAssistant` Cloud
  Code function (OpenAI key kept in the Back4App server environment, never in the browser)
- Conversation history kept for the page session; **New chat** clears it
- The assistant does not read or change Parse data and is told not to invent company policies

[0.4.0] - 2026-12-04
Employee scheduling MVP (mulch routes) and customer dashboard
Added
- Employee sign-in restricted to the Parse `Employee` role; `/employee/jobs` and `/employee/schedule`
- Modular data layer (`src/Services/db/`) that maps Parse objects to plain objects
- Weekly schedule solver service (`solver/`, Python + OR-Tools CP-SAT): trailer capacity and color
  loads, debris-last rule, deliveries over 12 yd, customer blackouts, crew hours, lead level,
  GM double-booking, equipment limits, recommended team size
- Week grid and day calendar with drag-and-drop edits, live rule checks, save draft / finalize
- Finalizing a schedule publishes `Appointment` records that the customer portal shows
- Seed script for schema, permissions, dispatcher login and a demo week
- Customer dashboard: next and previous appointments, completed service history and the
  customer record, loaded through the `findCustomerForCurrentUser` Cloud Code function
- Customers can submit service requests (`createServiceRequest` Cloud Code function)
Changed
- Back4App keys moved from `src/environments.js` to `.env`
- Customers can no longer create other customer records from the portal

[0.3.1] - 2026-11-29
Customer portal sign-in
Added
- Customer sign-in, registration and dashboard pages
- Site footer with customer navigation

[0.3.0] - 2026-11-05
Added Auth and Protected Routes
- Added Authentication (Register and Login and Logout)
- Made Home and About pages Protected Routes

[0.2.0] - 2026-10-16
Added routing and parsing.
- Routing between Home and Add Customers pages
- Parse models (Customer, Service) with Customer pointing to Service
- Form and home page load and save data with Parse
