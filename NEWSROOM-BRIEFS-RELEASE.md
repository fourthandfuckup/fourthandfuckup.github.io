# Newsroom Briefs — staged release
Status: prepared for review; not deployed. No database changes or test publications have been made.

## Architecture
- The homepage uses the same three rows and one DOM section on desktop/mobile; it fetches published briefs independently of investigation and edition loading.
- New table `tribune_newsroom_briefs` uses RLS: anonymous access to published text fields only; editor-owned rows require existing Tribune editor membership. Drafts and archived records are not public through the brief table.
- The existing edition draft gets one optional array of selected brief IDs. With no selected briefs and no historical brief snapshots, the existing publication path is unchanged. With briefs, a SECURITY INVOKER transaction publishes selected drafts and saves their snapshots in the existing edition content. Edition snapshots are retained on replacement without republishing their source briefs.
- The three-brief homepage limit is independent of edition archive capacity. Unpublishing or archiving a brief removes it from the homepage; already published edition snapshots remain historical records. Standalone archived briefs are retained in the private editor library.
- Related investigations use existing published static articles, standalone articles, and published edition articles; edition links target the individual full investigation. Each new brief starts without a link.
- The historic original edition is preserved as originally published; current homepage and Frank's biography footer branding are updated.

## Required pre-release checks
1. Use a separate local or nonproduction Supabase environment; inspect the migration, RLS/grants and RPC. Apply `newsroom-briefs.sql` there only. Check unauthenticated draft reads and noneditor writes are rejected, authorised owner can create/edit, and data is isolated from live. Do not use production tables for test fixtures.
2. Run `node test-newsroom-briefs-unit.cjs` (passes in-memory tests). To run browser tests, serve the repo at localhost:8877 and run `node test-newsroom-briefs.cjs` with an installed Playwright browser or CHROMIUM_PATH. Browser script intercepts all external requests; local Chromium was missing, so browser tests remain pending.
3. Confirm actual desktop/mobile layouts including all assets and the archived edition deep links. Confirm no-brief edition publishing, existing headline rotation, archive, comic and crossword workflows, edition selection save/reopen, publication rollback on invalid brief, archive snapshot immutability, and independent publishing in the isolated DB.
4. After editor signs off, apply the additive schema to production (no test records) and confirm RLS/grants. Merge the reviewed PR and verify live assets/cache version. No test publication on live. Keep production publish path unchanged before approval.

## Rollback
Revert the code merge if needed. Leave the additive database schema intact to protect any real editorial content; do not drop tables or clear arrays as a rollback.
