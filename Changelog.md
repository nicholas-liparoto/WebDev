Change Log
All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog and this project adheres to Semantic Versioning.

[Unreleased] - yyyy-mm-dd
Here we write upgrading notes for brands. It's a team effort to make them as straightforward as possible.

Added
LANDSCAPE-0 
LANDSCAPE-2 
Changed
Fixed

[0.2.0] - 2026-10-16
Added routing and parsing.
- Routing between Home and Add Customers pages
- Parse models (Customer, Service) with Customer pointing to Service
- Form and home page load and save data with Parse

[0.3.0] - 2026-11-05
Added Auth and Protected Routes
- Added Authentication (Register and Login and Logout)
- Made Home and About pages Protected Routes

[0.5.0] - Unreleased
Real weeks from Jobber and editable job details
- `scripts/jobber_export.py` exports a week of jobs from the Jobber quoting app (read-only)
- `scripts/import-week.mjs` geocodes addresses (Google) and loads jobs, customers and the week's
  crew roster into Back4App; re-runs keep fields edited in the app
- Job editor on the Jobs and Schedule pages: mulch, debris, man-hours, team size, level, GM,
  equipment (including adding new equipment) and customer blackout windows
- Weekend columns appear when a crew works Saturday or Sunday
Changed
- `Customer` class is employee-only (anyone may still create one); the portal reads it through Cloud Code

[0.4.0] - Unreleased
Added employee scheduling MVP (mulch routes)
- Employee sign-in restricted to the Parse `Employee` role; `/employee/jobs` and `/employee/schedule`
- Modular data layer (`src/Services/db/`) that maps Parse objects to plain objects
- Weekly schedule solver service (`solver/`, Python + OR-Tools CP-SAT): trailer capacity and color
  loads, debris-last rule, deliveries over 12 yd, customer blackouts, crew hours, lead level,
  GM double-booking, equipment limits, recommended team size
- Week grid and day calendar with drag-and-drop edits, live rule checks, save draft / finalize
- Seed script for schema, permissions, dispatcher login and a demo week
Changed
- Back4App keys moved from `src/environments.js` to `.env`

