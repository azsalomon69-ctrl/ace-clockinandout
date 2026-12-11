# Shared UI theme and typography

ACE retains its native HTML/CSS/JavaScript architecture. The official shadcn initializer was executed with the Nova/Base preset and stopped because it could not detect a supported framework. The user explicitly chose theme and fonts only; React, framework scaffolding and CLI configuration were not added.

## Theme

frontend/css/foundation.css contains the neutral semantic pairs from the official shadcn registry/themes.ts source: background/foreground, card, popover, primary, secondary, muted, accent, destructive, borders, inputs, ring and sidebar. The existing data-theme toggle remains unchanged. The dark sidebar primary is neutralized too. All entry points load foundation.css before app.css.

Legacy color declarations were replaced in their existing stylesheets rather than covered with another overriding layer. Existing --ace-* and --employee-* names now reference shared semantic tokens; dimensional variables such as --ace-sidebar remain lengths. Teal/navy UI literals are neutralized. Success, warning and destructive colors remain distinguishable. Existing logo/project assets and project-defined colors remain content.

Supporting dark buttons are deliberately darker than cards, retaining the earlier readability fix.

## Typography

Geist Sans and Geist Mono variable WOFF2 files are served locally from frontend/assets/fonts/geist, covered by OFL.txt. Source: https://github.com/vercel/geist-font

Body: 400. Controls and labels: 500. Subheadings: 600. Page headings and important totals: 600–700. Existing component hierarchy and responsive scales remain, with captions/labels raised to at least 12px. Buttons keep 12px extra-small, 12.8px small and 14px default/large; user-selected accessibility font preferences remain supported. Code, preformatted text and keyboard examples use Geist Mono.

## Dropdown and alignment fixes

The client project menu now owns an opaque popover surface and foreground, with a stacking layer above page content. Its arrow uses a stable CSS chevron instead of a font glyph. Filter selects and date triggers share a 36px height, increasing to 44px on mobile. Project tags avoid mid-word wrapping after the type-size increase. These changes do not alter filters, APIs, routes, permissions or database records.

## CSS ownership after cleanup

- `foundation.css`: shared theme tokens, Geist fonts and stable design aliases.
- `components.css`: existing standardized button controls and their states.
- `responsive.css`: existing admin responsive rules; other feature breakpoints remain with their owners.
- `app.css` is an ordered import manifest for nine `app-01-*.css` through `app-09-*.css` sections. The sections cover base/legacy rules, shell/dashboards, settings/details/loading, reports/accessibility/themes, account/management pages, dashboard controls, navigation refinements, palette/clock states and final workspace refinements.
- Section numbers preserve the original cascade; do not regroup or alphabetize rules across sections. Relative asset URLs stay unchanged because all sections remain in the same CSS directory.
- Development uses native CSS imports. `scripts/css-source.mjs` expands the manifest for production and source assertions; the build emits one hashed application stylesheet and does not emit separate section assets.
- The consolidation utility can inspect the expanded stylesheet in dry-run mode, but refuses to overwrite the manifest with flattened CSS. Edit the section files directly.
- Feature owners remain `attendance-admin.css`, `shift-planning.css`, `holidays.css`, `client-*.css`, `public.css`, `landing.css` and `onboarding.css`.
- HTML link positions are preserved. In-app navigation accumulates stylesheets, so moving rules between owners requires checks across page switches, not only direct loads.
