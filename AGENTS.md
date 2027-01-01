# Starter engineering notes

## Ship
- Internal. Vercel builds the starter demo on main. Existing client sites use independent repositories.
- Pushing main deploys: yes
- This repo is public, so the home machine never runs its full check. Run `full` (see Run) before landing.
- **In a site started from this template, rewrite this section first.** Set the site's own tier (Revenue path as soon as it has an offer, a checkout or paid traffic), the `Pushing <branch> deploys: yes|no` line for its working branch, and `Batch ships: <whole hours>` if it should go live at fixed times.

## Git
Main-only. Work from current origin/main on a topic branch. Keep generated route manifests and local credentials out of commits.

## Run
- Use npm ci and npm run dev -- --port 3000. Use an available port in 3000 to 3099 for parallel previews.
- Checks: `python3 ~/.agents/skills/checks/checks.py quick` for what changed, `full` for everything. checks.json says what they run. The build needs no settings or secrets, only internet access for its fonts.
- By hand: npm run type-check, npm run lint and npm run build. The build generates the page and sitemap manifests first. After it, node scripts/check-pages.mjs / /privacy starts the built site on 127.0.0.1 and checks those pages and the admin login redirect.
- npm run lint reports known errors of the rules react-hooks/set-state-in-effect and react-hooks/immutability. checks.json leaves only those two out. Remove them there once the code is fixed.
- Run node --test scripts/blog-summaries.test.mjs and npx tsx scripts/test-blog-rename.ts and npx tsx scripts/test-category-rename.ts. Run NODE_ENV=test DISABLE_ADMIN_AUTH=true npx tsx scripts/test-seo.ts only with its isolated fixtures.

## Dev login
Use npm run setup-auth with the local settings described in .env.example. The default sign-in page is /admin/login. Use disposable test credentials for automated checks.

## Design
Preserve the existing design. Public layout and theme tokens live in src/components/layout and src/styles/globals.css. Admin navigation belongs in src/app/admin/layout.tsx.

## Performance
- Public HTML is static where possible. The head script applies a saved theme before paint.
- Use src/lib/blog/blog-utils.ts for public and admin reads. Only immutable Vercel deployments keep article summaries between requests. Writable installs invalidate the blog index and article routes after successful saves.
- The admin dashboard loads one overview. SEO panels load their own data on first use. Configuration saves notify open tabs without polling.
- Keep public content and admin data separate. Draft preview links and files in public/ are accessible by URL. Never put private content there.

## Related repos
This template stands alone. Updating it does not change sites already created from it.
