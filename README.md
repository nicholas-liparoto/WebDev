# WebDev

To run: `npm install` then `npm run dev`

## Customer dashboard data

The customer portal uses the authenticated Parse user to call the
`findCustomerForCurrentUser` Cloud Code function in `cloud/main.js`. Deploy that
function to the same Back4App app before using the dashboard. It finds the
customer whose `Customer.user` pointer references the authenticated `_User`,
then reads that customer's service and appointments. Customer and appointment
queries run server-side with the Master Key, which must never be added to this
frontend.

The Cloud Code function only returns a customer record when exactly one match is
found. It reports no matches and duplicates without exposing customer records to
other users. Keep `Customer` class permissions private; do not enable public read
access to support this lookup. If the function is unavailable, the dashboard
shows the backend setup requirement. Each existing Customer record must have its
`user` pointer set to the correct `_User`; the lookup intentionally does not fall
back to email matching or modify customer records.

The schema represented by this app has `Customer.email`, `Customer.firstName`,
`Customer.lastName`, `Customer.preference`, and a `Customer.service` pointer to
`Service.name`. The `Appointment` class supports `customer`, `service`,
`scheduledDate`, `completedDate`, `status`, and `notes`. The dashboard uses
future appointments with status `Scheduled` for the next appointment and
completed appointments ordered by `completedDate` for service history.
Registration creates a Parse user only and does not create or update a
`Customer`. The Request a Service feature calls the authenticated
`createServiceRequest` Cloud Code function and creates only a `ServiceRequest`;
it does not create an `Appointment`.

Run the focused lookup and registration tests with `npm test`, and create a
production bundle with `npm run build`.
