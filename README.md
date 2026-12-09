# OneBase site

A static marketing and early-access site for OneBase, a working name. No build
step, trackers, third-party fonts, or runtime dependencies are required.

## Run locally

From the repository root, run `python3 -m http.server` and visit
<http://localhost:8000/>. JavaScript is needed for the signup form; the rest of
the site has static fallback content.

For the tests, install Node.js 24 and run:

```sh
npm ci
npm run test:unit
npx playwright install --with-deps chromium
npm run test:e2e
```

To use an already-installed Chromium, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`
to its path before running the e2e tests.

## Design

The page follows the "Modules" design: one long page (`index.html`) styled by
`css/styles.css`, whose colours and fonts are CSS variables at the top of the
file. It is light-only. The hero's app tile animation is disabled under
`prefers-reduced-motion`. On phones the nav collapses into a menu button when
JavaScript is available, and stays a visible row of links without it.

## Rename the site

Change `brandName` in `js/config.js`; change `tagline` there too if needed.
JavaScript fills the visible brand and tagline from that configuration on both
pages. Update the static fallback text in `index.html` and `privacy.html` as
well, so visitors without JavaScript see the new name. The configuration also
contains the demo, source, site, and contact values.

## Configure early access

The committed Supabase URL is public and the publishable key is deliberately a
placeholder. Before accepting signups, the owner must:

1. Review `supabase/migrations/20261206_waitlist.sql`. In the correct Supabase
   project, open the SQL Editor in the dashboard, paste the migration, and run
   it manually. **The migration has not been applied by this repository.**
2. In `js/config.js`, replace `supabasePublishableKey` with the project's
   publishable key (the public client key, not a service-role key). The form
   displays a friendly error until configured.
3. Keep `contactEmail` set to an address monitored for early-access and removal
   requests. If it changes, update the static HTML fallbacks too.
4. Publish the resulting site only after reviewing these values and the
   migration. Never put a service-role key, database password, AI provider key,
   or other secret in the site or repository.

The migration allows anonymous inserts only; it does not allow API reads. To
read the list, use the Supabase dashboard Table Editor with an authorized account,
or run a query in the dashboard SQL Editor with its privileged role. Keep any
service-role credentials out of client code and the repository. Duplicate
addresses are handled by a case-insensitive unique index.

## Deploy

GitHub Pages is enabled from `main` at
<https://killaskt.github.io/onebase-site/>. It currently displays the README;
after review and merge into `main`, Pages will publish the static site from the
repository root. The `.nojekyll` file disables Jekyll processing. No database
migration is applied automatically by deployment.

The font files in `fonts/` are self-hosted Instrument Sans and Geist Mono; their
SIL Open Font License texts are included alongside them.
