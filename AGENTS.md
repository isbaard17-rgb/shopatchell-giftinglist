# Shopatchell project guide

- `public/` holds the Indonesian HTML, responsive styles, and original SVG artwork. `public/app.js` is generated from `src/main.js`; do not edit or commit it.
- `src/main.js` handles browser rendering, filters, polling, and admin interactions. `src/orders.js` shares statuses and date helpers with the server. Escape database and user strings before rendering HTML.
- `netlify/server/index.ts` is the request-driven API. Maintain the public/private response boundary: public requests may find an exact Buyer ID but must not return it or internal notes. Verify the Identity session with the configured site's Identity service, require the `admin` role, and check origin for writes.
- `db/` owns the Drizzle schema and Netlify Database client. For schema changes, generate a migration in `netlify/database/migrations/` with `npx drizzle-kit generate --name <migration_name>` and let Netlify apply it.
- `netlify/server/demo.ts` contains fictional display-only records. Do not copy buyer data from the reference site, seed demo orders into the database, or send chat or screenshot content to logs. AI results are drafts until explicitly saved by an admin.
- Use two-space indentation, descriptive names, and `YYYY-MM-DD` dates. The site and gift schedule use WIB (`Asia/Jakarta`); gift date arithmetic uses calendar days. Keep the stored order date/time pair in WITA for compatibility and convert it at the API boundary when an order has a time.
