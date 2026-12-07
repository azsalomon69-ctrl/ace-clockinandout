# Landing and loading-screen redesign

## Compatibility and component selection

ACE remains native HTML/CSS/JavaScript with its existing Express API, static frontend build, Supabase authentication and routes. No React, Next.js, Tailwind migration or new npm dependency was introduced.

| Library | Evidence inspected | Decision |
|---|---|---|
| Magic UI | Actual MIT Border Beam and Blur Fade source, using React/Motion | Adapted the masked offset-path border and small in-view blur/fade to native CSS, WAAPI and IntersectionObserver. License retained in assets/licenses/magic-ui.txt. One finite border pass; reduced motion disables it. |
| Tailark OSS | Dusk features, FAQ, pricing and footer source in tailark/blocks; installation guide | Used the content-first section patterns as design references, implemented with native semantic elements and original ACE copy. No gated blocks or React package installed. |
| Aceternity UI | Official installation requirements: React 19, Tailwind v4, Motion | Not installed: the runtime requirements do not match ACE, and the heavier visual effects were unnecessary. |
| Official shadcn/ui Blocks | Official block documentation and existing Base/Nova button source | Existing shared button and token foundation retained. Blue overrides are scoped to the landing page, including dark mode. Native details provide FAQ disclosure. |
| Motion | Official JavaScript quick start and animate API | Vanilla JavaScript is compatible, but the selected finite effects are small enough for native WAAPI/CSS. No additional animation runtime needed. |

Sources:
- https://github.com/magicuidesign/magicui/blob/main/apps/www/registry/magicui/border-beam.tsx
- https://github.com/magicuidesign/magicui/blob/main/apps/www/registry/magicui/blur-fade.tsx
- https://github.com/tailark/blocks/tree/main/registry/bases/base/dusk/blocks
- https://tailark.com/docs/quick-setup
- https://ui.aceternity.com/installation
- https://ui.shadcn.com/blocks
- https://motion.dev/docs/quick-start

## Content and behavior

The user selected organization-managed access information and role-based benefits instead of pricing or testimonials. No prices, endorsements, customer counts or performance claims were invented. The hero and four product previews use captures of the actual current application with anonymous sample records. Each preview has a desktop and mobile source; product-tab images load lazily. No separate mock workspace is presented as the product.

The page has a hero, feature cards, product previews, workflow, role benefits, access section, FAQ, final sign-in CTA and footer. All sign-in CTAs retain /login. The existing help modal, guest/session restoration, authentication scripts and backend integrations remain. Existing tour hash targets are preserved; the new preview tabs support arrows, Home and End.

The previous full-page wait for the 3D public tour was removed. Marketing content is available without JavaScript. The loading connection card retains retry/recovery behavior; the existing game is available on request rather than automatically starting its 3D assets. No fabricated loading percentage or timer was added.

## Logo

The user supplied a split light/dark monochrome mark. Shared visible branding uses theme-aware CSS display crops of that exact image, with multiply/screen compositing for the matching background. Source pixels are unmodified. The compact favicon is a vector adaptation with system-theme-aware fills. Logos are used in landing, sign-in, shared role sidebars, client headers, 404 and loading screens. The landing previews have been recaptured from the application with the current monochrome mark and neutral workspace styling.

## Accessibility and performance

- Geist Sans throughout; Geist Mono for format labels.
- Mobile navigation has expanded state, Escape dismissal and focus restoration.
- Preview tabs use tab/tabpanel semantics and keyboard activation.
- Native FAQ disclosure; visible focus rings; skip link.
- The landing page is dark-only, including first paint and saved light-preference visits. It has no theme switch and does not overwrite workspace appearance preferences. Blue accents remain landing-scoped.
- Mobile header stays on one row, hero actions stack, and preview pictures use phone-sized captures.
- A static blurred gradient halo adds depth without continuous animation.
- Effects run once; reduced-motion changes cancel active reveal effects.
- Product images reserve dimensions and load lazily; no public 3D scene or animation framework is requested on the default page.
- Default loader avoids downloading game assets until the user asks to play.
