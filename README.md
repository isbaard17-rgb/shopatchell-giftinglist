# Shopatchell — Gift List & Order Tracker

Shopatchell is an Indonesian Mobile Legends gift tracker. Customers can look up an order by their full Buyer ID, nickname, or sender account, check its scheduled gift date, and filter the queue by category, date, reseller, or status. The site clock, order entry, and gift schedules follow WIB (`Asia/Jakarta`). Orders with a time are converted from the database's existing WITA representation; date-only orders and scheduled gift dates keep their calendar dates.

The website uses HTML, CSS, and browser JavaScript bundled by esbuild. The API is a Netlify Server with Netlify Database (Postgres and Drizzle), Netlify Identity, and Gemini through Netlify AI Gateway.

## Local development

Use Node.js 24+ and Netlify CLI 27.17.0+ for the Netlify Server runtime. In a checkout linked to the Netlify project:

```sh
npm ci
npm run build
netlify dev --port 8889
```

The site is available at `http://localhost:8889`. Run `npm run build` again after editing `src/`. Test Identity and AI on a published Netlify deploy: local dev does not emulate Identity, and AI Gateway requires a production deploy. Netlify applies the checked-in database migration on deploy.

## Managing orders

The first administrator needs an Identity invitation with the `admin` role. The site accepts the invitation, handles password recovery, and verifies the role on every protected API request.

- **Input Manual** adds or edits an order. If no Gift Date is supplied, the tracker schedules it seven days after Order Date.
- **Impor CSV** accepts up to 500 orders at a time and provides a downloadable template. The required columns are `category`, `item`, `nickname`, and `orderDate`. Use `YYYY-MM-DD` for dates and WIB for `orderTime`. A legacy `Jam Order (WITA)` column is converted to WIB when no WIB time is provided.
- **Smart Input AI** reads pasted chat and/or a PNG, JPEG, or WebP screenshot. Review and correct each draft before saving. Remove sensitive information from the source before sending it for analysis.

The public queue shows sender account names, masks full Buyer IDs, and never returns internal notes. It shows clearly marked fictional examples while there are no real orders. Examples are never stored in the database or shown in the admin queue.
