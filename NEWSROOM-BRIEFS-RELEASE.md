# Newsroom Briefs — staged release
Status: local PostgreSQL 17 and Chromium acceptance tests passed; Newsroom Briefs not deployed. Standalone production edition foreign-key repair applied and validated on 2026-12-16. No production content rows changed or test publications.

## Architecture
- The homepage uses the same three rows and one DOM section on desktop/mobile; it fetches published briefs independently of investigation and edition loading.
- New table `tribune_newsroom_briefs` uses RLS: anonymous access to published text fields only; editor-owned rows require existing Tribune editor membership. Drafts and archived records are not public through the brief table.
- The existing edition draft gets one optional array of selected brief IDs. With no selected briefs and no historical brief snapshots, the existing publication path is unchanged. With briefs, a SECURITY INVOKER transaction publishes selected drafts and saves their snapshots in the existing edition content. Edition snapshots are retained on replacement without republishing their source briefs.
- The three-brief homepage limit is independent of edition archive capacity. Unpublishing or archiving a brief removes it from the homepage; already published edition snapshots remain historical records. Standalone archived briefs are retained in the private editor library.
- Related investigations use existing published static articles, standalone articles, and published edition articles; edition links target the individual full investigation. Each new brief starts without a link.
- The historic original edition is preserved as originally published; current homepage and Frank's biography footer branding are updated.

## Second-round acceptance tests (2026-12-16)
- Real local PostgreSQL 17.5 (PGlite, synthetic schema reconstructed from live read-only metadata) passed RLS membership, ownership, anonymous visibility, RPC permission, atomic rollback, independent publication, unpublish/archive and immutable edition snapshot tests.
- Reproduced an existing production blocker: the live archive's source_edition_id FK points to the old shared tribune_editions table, not tribune_prod_editions. The guarded, standalone PRODUCTION-LIVE-EDITION-FK.sql migration fixes plain edition publishing and aborts if legacy archive references would be invalidated. Tested locally.
- Chromium (actual rendered HTML/CSS, external API requests intercepted with fixtures) passed desktop/mobile layout, max-three rotation, draft-only empty state, three-headline hierarchy, footer cleanup and related-link isolation. Brief sections inspected visually. Existing art assets were retrieved for local testing; external fonts were blocked.
- Actual Edition Manager browser flow with mocked APIs passed saved selection and reopening, private export (includes selected briefs), both detailed and front-page private proof, correct optional RPC vs legacy no-brief insert path, crossword payload and archived investigation deep-link. Archive comic and crossword controls remained present.
- Run `node test-newsroom-briefs-unit.cjs`; run `NODE_PATH=/path/to/test/node_modules node test-newsroom-briefs-postgres.cjs` with @electric-sql/pglite@0.3.14; serve repository on localhost:8877 and run both browser scripts with Playwright and a Chromium executable (CHROMIUM_PATH).
- No test database/fixture publication was made in production; the requested paid Supabase branch was declined. Live integration with actual Supabase auth, storage, API grants and deployment remains to be verified.

## Release order
1. COMPLETE (2026-12-16): independently applied the approved archive FK repair, and verified the validated constraint references tribune_prod_editions. No existing archive/draft rows were modified. Newsroom Briefs migration remains unapplied.
2. Approve the additive briefs migration and code release separately. Apply schema, verify RLS/grants and empty table; merge the reviewed PR and verify deployed assets/cache versions. No fixture publication on production.
3. Verify the production editor can create a private brief and view a genuine editorial proof, only publish intended approved content. Keep existing crossword, comic and article workflow intact.

## Rollback
Revert the code merge if needed. Leave the additive database schema intact to protect any real editorial content; do not drop tables or clear arrays as a rollback.
