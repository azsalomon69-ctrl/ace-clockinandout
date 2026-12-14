# ACE button system

Reference inspected December 5, 2026: shadcn/ui Base Button and Nova styling, upstream commit f171c8ffcd10316e1133fc176d5c67cbe862c03c.

- Documentation: https://ui.shadcn.com/docs/components/base/button
- Component: https://github.com/shadcn-ui/ui/blob/f171c8ffcd10316e1133fc176d5c67cbe862c03c/apps/v4/registry/bases/base/ui/button.tsx
- Styling: https://github.com/shadcn-ui/ui/blob/f171c8ffcd10316e1133fc176d5c67cbe862c03c/apps/v4/registry/styles/style-nova.css (Button section)

The official component uses Base UI ButtonPrimitive, class-variance-authority and cn. ACE is a native HTML/CSS/JavaScript application and does not install those React dependencies. components.css translates the source rules; button-controls.js maps existing action classes to the documented data-slot, variant and size vocabulary. Existing DOM nodes, form semantics, handlers and links remain intact. Authored data-variant and data-size attributes accept exactly the documented six variants and eight sizes; automatic legacy classification does not overwrite them. The documented rounded-full class and data-icon inline-start/inline-end placement are supported. Native button groups use data-slot="button-group".

Variants: default, secondary, outline, destructive, ghost, link. Nova sizes: default/icon 32px, sm/icon-sm 28px, lg/icon-lg 36px, xs/icon-xs 24px. Medium typography 14px, small 12.8px, icons 16px (small 14px), 8px radius. Shared focus ring, invalid, expanded, disabled and pressed states follow Nova. Destructive uses tinted red, not an invented extra variant.

Intentional ACE adaptations:
- Correction: buttons now use the official neutral theme tokens from registry/themes.ts, including LIGHT primary surfaces in dark mode. The application now uses the shared neutral theme, including page and sidebar surfaces. The earlier teal/navy button customization did not match the supplied reference and has been removed.
- Touch targets grow to 44px on mobile/coarse pointers. Native calendar grid geometry remains specialized.
- Existing user font preferences remain supported.
- aria-busy feedback uses ACE's existing loading lifecycle and spinner. shadcn's Button does not supply its own loading prop or submission guard. Existing handlers retain responsibility for disabling submissions.
- Reduced-motion preference disables transitions and spinner motion.
- Calendar/select options, segmented selections, Google provider control, sidebar controls, activity disclosures, project cards and loading-game targets are compound/domain controls, not additional shadcn variants. Their required geometry and semantics remain intact. Ordinary action surfaces use the six variants. Sidebar tooltip positioning, collapse rotation and navigation grouping are explicitly excluded from generic action replacement.
- Existing native anchors stay links; no role=button is added to navigation links, following official As Link guidance.

Legacy CSS ownership: ordinary action presentation is centralized; replaced ordinary rules were removed and mixed/specialized rules were guarded so compound controls retain their own geometry. This repair restores 324 previously deleted specialized declarations through guarded rules (current migration: 646 removed, 2066 guarded versus 970 removed, 1732 guarded before repair). No business logic, API, routes or permissions change.

Neutral theme source: https://github.com/shadcn-ui/ui/blob/main/apps/v4/registry/themes.ts (neutral entry). All button theme values are scoped to --ace-action-*; shared page theme tokens now live in foundation.css (see ui-theme.md).

Buttons use weight 500 from the locally hosted Geist Sans variable font, from the official vercel/geist-font repository. Font license: frontend/assets/fonts/geist/OFL.txt. Extra small 12px, small 12.8px, default/large 14px; large changes height rather than enlarging text.

Readability correction: global anchor color/hover rules exclude standardized action links, so buttons such as Manage Schedules inherit their variant foreground. Dark secondary (#0a0a0a) and outline (#101010) surfaces are deliberately darker than ACE raised cards. Dashboard desktop quick actions use content-sized flex items rather than four equal-width grid tracks; mobile keeps full-width targets.

## Button coverage check — December 14, 2026

Rechecked the official Base Button component and Nova Button styles at https://ui.shadcn.com/docs/components/base/button and the linked shadcn-ui/ui source repository. All 25 HTML pages containing native buttons load the shared classifier and stylesheet (250 static buttons; dynamic buttons are classified by the existing observer).

Inline images/SVGs receive the documented data-icon placement when it was not authored. Compact corners and expanded states follow Nova styling. Busy actions render one spinner, including the existing native loading lifecycle, and respect reduced motion. Existing Google branding, chosen dark action surfaces, touch targets, font preferences and compound-control geometry remain intentional native adaptations. This is not an installation of the React Button component.
