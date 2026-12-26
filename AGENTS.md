# Working agreements

Bun is the runtime and toolchain. Use `bun <file>`, `bun test`, `bun build`,
`bun install`, `bun run <script>`, and `bunx <package>` instead of their Node
equivalents. Bun loads `.env` automatically, so do not add dotenv.

Prefer built-ins over dependencies: `Bun.serve` (not Express), PostgreSQL via
Drizzle and Bun SQL, the built-in `WebSocket`, `Bun.file` (not `node:fs`), and `Bun.$`
(not execa). For Bun API details, read `node_modules/bun-types/docs/**.mdx`.

- Product overview and commands: [README.md](README.md)
- Teaching flow, simulation rules and seed fixtures: [TEACHING.md](docs/TEACHING.md), [RESEARCH_MODEL.md](RESEARCH_MODEL.md), [DEMO_EXPERIMENT_CATALOG.md](docs/DEMO_EXPERIMENT_CATALOG.md)
- Runtime settings and isolated demos: [OPERATIONS.md](docs/OPERATIONS.md)
- Database operations: [DATABASE.md](DATABASE.md)
- Security, production headers, dependency audit: [SECURITY.md](SECURITY.md)
- Material Design 3 tokens and `@mui/material` primitives: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)
- Release acceptance, risk hotspots and statistics baselines: [TESTER_RISK_CHECKLIST.md](docs/TESTER_RISK_CHECKLIST.md), [STATISTICAL_TEST_CHECKLIST.md](docs/STATISTICAL_TEST_CHECKLIST.md)

## Style System

- Use the single Google Material Design 3 Productivity Light theme source in `styles/theme.css` paired with `src/theme/mui-theme.ts` (`createPortalMuiTheme`) and `MaterialThemeProvider` (`@layer theme, base, mui, components, utilities;` with `<StyledEngineProvider enableCssLayer>` and no global `CssBaseline`); do not create per-app theme copies.
- Option B three-portal role identities are scoped inside the single `styles/theme.css` via static `<html data-portal="student|teacher|admin">` (zero-FOUC): Student defaults to Google Blue (`#0b57d0`), Teacher to Material Teal (`#006a71`), and Admin to MD3 Indigo-Purple (`#523a8f`), verified by `check:styles` across all 162 WCAG AA/AAA contracts (3 portals × 54 checks).
- Keep `MuiButtonBase` ripple disabled (`disableRipple: true`). Set `transitionDuration: 0` on `Dialog`, `Popover`, and `Menu`, and `closeAfterTransition: false` on `Modal`.
- Eliminate "AI template" clutter: never use dark `#0c213b` sidebars/headers, `.institutional-grid` backgrounds, split dark-poster login screens, rainbow `IconTile` badges on `KpiStatCard`, or stacked tinted callout boxes.
- Do not use Tailwind palette classes such as `bg-slate-50`, `text-indigo-500`, `border-emerald-500/20`, or `shadow-rose-500/20` in TSX.
- Use MD3 semantic tokens instead: 5-tier Surface Container ramp (`surface-container-lowest`/`card` `#ffffff`, `surface-container-low` `#f5f7fb`, `surface`/`background` `#eff3f9`, `surface-container`/`muted`/`navigation` `#e8eef6`, `surface-container-high`/`secondary` `#dfe7f2`, `surface-container-highest` `#d5dfec`), `outline-variant`/`border` (`#cdd7e4`), `outline`/`input` (`#6c737d`), `foreground` (`#1b1f24`), `muted-foreground` (`#3e444c`), `primary` / `primary-container`, `accent`, `tertiary`, `navigation-*`, `success`, `warning`, `info`, `destructive`, and `auxiliary`.
- `X-foreground` always means "text on a filled `bg-X`" (e.g. `bg-auxiliary text-auxiliary-foreground`, `bg-tertiary text-tertiary-foreground`). For standalone emphasized auxiliary text on normal backgrounds, use `text-auxiliary-strong`.
- Follow the MD3 3-card taxonomy to avoid white-box-in-white-box flattening: `elevated` (`bg-surface-container-lowest border-outline-variant shadow-surface`) for active focus workbenches, `filled` (`bg-surface-container border-transparent shadow-none`) for passive guidance/reference panes, and `outlined` (`bg-surface-container-lowest border-outline-variant shadow-none`) for peer reading/form grids.
- Status badges should use `StatusBadge` (MUI `Chip`, `8px` radius); understated tonal icon containers should use `IconTile`; clean analytics metric cards should use `KpiStatCard` (no colored `IconTile`); page section headers should use `PageHeader`.
- Use semantic typography utilities (`Roboto` + `Noto Sans SC` with native `400` Regular and `600` SemiBold WOFF2 subsets): `text-display`, `text-page-title`, `text-section-title`, `text-subheading`, `text-body`, `text-label`, and `text-meta`. Use `font-semibold` (600) for display/page/card titles, KPI numerals (`tabular-nums`), active nav/tabs, and table headers, `font-medium` (500) for buttons/badges/labels, and `font-normal` (400) for body copy; normal HTML text must not be smaller than 14px.
- Use MD3 semantic shapes: `rounded-pill` (`9999px` for buttons and active nav pills), `rounded-control` (`8px` for inputs, selects, chips), `rounded-surface` (`12px` for cards, menus, popovers), and `rounded-overlay` (`24px` for dialogs and login cards); reserve `rounded-circle` for real circles and `rounded-toggle` for switch tracks. Use MD3 3-level neutral elevation (`shadow-surface` Level 1 focus cards, `shadow-surface-hover` Level 2 interactive hover, `shadow-floating` Level 3 floating overlays; zero colored shadows).
- Do not compose semantic colors with opacity suffixes. Use explicit `*-muted`, `*-border`, `*-container`, and `*-hover` tokens.
- Raw type/radius/shadow utilities, gradients, blur effects, hover scale/translation, whole-control `disabled:opacity-*`, and `transition-all` are rejected by `check:styles`.
- `src/components/ui/**` is backed by `@mui/material` while preserving compound APIs and accessibility contracts (`accessible-name.ts`, `TableHead scope="col"`, controlled overlay focus restore, `inert` background isolation). Verify with `bun run audit:shadcn [component ...]`; never overwrite these files from the shadcn registry.
- The project is light-only (desktop `>=1024×768`): there is no dark theme, no theme toggle, and `dark:` or viewport-responsive variants must never be used.
- Run `bun run check:styles` after style changes.

## This repository

- Three SPAs: `src/student`, `src/teacher`, `src/admin`. One `Bun.serve` entry in `src/index.ts`.
- Keep `src/domain` independent of portals, React, database, browser and server APIs. [The architecture test](src/domain/architecture.test.ts) follows transitive imports.
- Do not import `src/server/**`, `src/db/**`, or `storage-files` from SPA pages or components. Browser bundles have no `process.cwd()`.
- Production `scripts/build.ts` inlines `process.env.DEV_AUTH_MODE` to `"0"`. Read build flags as member expressions so `define` can replace them. `DEMO_MODE` is independent: keep it off at both build time and runtime outside isolated demos.
- PPS default size-field selection lives in `src/student/experiment/pps-size-field.ts`.

## Verification and data safety

- Run `bun run test:unit` for the isolated suite, or `bun test --isolate <path>` for a focused check. `bun run verify` includes static migration checks, not a live upgrade.
- `bun run test:db` writes directly to `TEST_DATABASE_URL`. Use a migrated, disposable test database and isolated storage. `bun run ci:local:full` and `bun run test:compatibility` each provision temporary databases and must be run separately for release checks.
- Pair each database with its own working directory's `storage/`. Never use seed, reset, or cleanup commands to upgrade an existing deployment.
- `bun run check:docs` checks local Markdown file targets only. When changing a handout, update the matching HTML and exported copies listed in [TEACHING.md](docs/TEACHING.md), then inspect the rendered pages. Keep `CLAUDE.md` linked to this file.
