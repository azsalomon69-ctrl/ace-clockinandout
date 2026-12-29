# ACE client UX research and interaction standards

## 1. Research report and evidence

This is a literature-informed design review and static audit of the client implementation, not a user study or an accessibility certification. No completion-rate improvements or user-test results are claimed. Research was completed before changing Parts 4–5. It does not authorize an application-wide redesign.

**Research-backed principles.** People bring expectations formed by other interfaces. A mismatch between those expectations and the application's behavior creates uncertainty. ACE should therefore expose projects, dates, employees and actions using the vocabulary of attendance reporting, rather than requiring clients to learn internal database terminology. Jakob's Law is a design principle, not a guarantee that copying a popular product will improve this particular application. [NN/G: Mental Models](https://www.nngroup.com/articles/mental-models/) explains both prior expectations and differences between individual users.

Nielsen's heuristics provide a review framework: communicate system state, use understandable language, offer recovery, remain consistent, prevent errors and reduce recall. In ACE, this means an identifiable current page, visible filters, labelled actions, truthful loading/error states and readable status text. These are qualitative review criteria; they are not numerical evidence that a specific layout is optimal. [NN/G: 10 Usability Heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/).

Progressive disclosure can defer secondary choices while keeping a task's essential controls visible. The client report should expose its employee selection and date range; individual activity details can remain expandable. Hiding essential report scope behind onboarding would be the wrong trade-off. [NN/G: Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/).

**Accessibility requirements.** Keyboard users need a persistent visible focus indicator. Custom controls also need their matching semantics and keyboard behavior; visual resemblance alone is insufficient. Searchable single-choice combobox behavior should not be indiscriminately applied to a multi-checkbox picker. [WCAG: Focus Visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html), [WAI-ARIA: Combobox Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/).

**Established conventions.** Spreadsheet applications distinguish sorting from filtering, expose selected criteria, and allow users to clear them. This is a useful reporting convention for ACE, not a reason to copy a spreadsheet's entire interface. [Google Sheets: Sort and filter your data](https://support.google.com/docs/answer/3540681). Sidebar destinations, visible table headings, labelled pagination and explicit dialog dismissal are additional industry conventions; they remain design hypotheses to validate with ACE clients rather than findings from a new comparative product study.

**Official component verification.** The official shadcn Base Combobox documentation and actual repository source were inspected. The source wraps Base UI React primitives and composes inputs, popup content and selected-value presentation. It cannot be imported into ACE's existing native pages unchanged. ACE retains its current shadcn-style tokens and native component architecture; the client picker is a documented native adaptation, not a claim that a React component was installed. [Official documentation](https://ui.shadcn.com/docs/components/base/combobox), [actual source](https://github.com/shadcn-ui/ui/blob/main/apps/v4/registry/bases/base/ui/combobox.tsx).

## 2. Consolidated ACE UX standards

These are application recommendations derived from the inspected code and the task, not quotations or universal rules:

- Every client report makes its project, employee, date, timezone and view scope discoverable before export.
- Draft filter edits show an unapplied state. Apply commits the criteria together. Pagination and exports use the applied snapshot, never a mixture of old results and new controls.
- “All employees” means all authorized employees. An empty selection never silently means no access, and a partial search page never means the whole directory.
- Multiple selection remains open while choosing people. Show selected names and a count; expose removal, clearing, searching and Done. No modifier-key knowledge is required.
- Search narrows available choices without erasing choices already selected. Project changes reset incompatible employee selections visibly.
- A history status label reflects recorded or planned facts. Removing a label must not delete the underlying shift, suppress hours or recalculate attendance.
- Preserve the established Geist typography, neutral themes, focus treatment, button variants, spacing and radii. Do not add another branding layer.
- Loading and error states preserve layout and distinguish unavailable information from a genuine zero or empty result.

## 3. shadcn/ui implementation guide

The table specifies ACE's intended use and safeguards. It is not a substitute for the official component APIs. Use existing native equivalents where already established; introduce React only under a separately approved architecture change. [Select documentation](https://ui.shadcn.com/docs/components/base/select), [Dialog documentation](https://ui.shadcn.com/docs/components/base/dialog), [Data Table guide](https://ui.shadcn.com/docs/components/base/data-table).

| Component family | ACE purpose / when to use | Expected behavior and common mistake to avoid | Consistency rule |
| --- | --- | --- | --- |
| Button | Apply, refresh, export and confirmation | Label the action; do not make every button primary | Shared variants and states; retain handlers |
| Sidebar / navigation | Move between attendance, History, Employees and planning | Stable destinations and visible current location; avoid disappearing labels | Same order and vocabulary across client pages |
| Breadcrumb | Return from a genuinely nested resource | A meaningful parent path; avoid decorative trails on flat pages | Add only when hierarchy exists |
| Tabs | Switch related views of one task | Clear selected state; avoid mixing navigation with unexplained filter changes | Preserve the existing route/view distinction |
| Dropdown menu | Contextual commands | Close after a command; avoid using a command menu for persistent multi-selection | Label commands and preserve focus return |
| Command menu | Optional quick navigation | Keyboard accelerator with visible alternatives; never the only route | Keep optional; no new shortcut-only features |
| Dialog / alert dialog | Employee details / consequential confirmation | Accessible title, Close, focus return; do not confirm harmless filter edits | Existing dialog frames and action placement |
| Field / input | Search, date and text entry | Visible labels and nearby errors; placeholders are not labels | Shared field dimensions and typography |
| Select | One status, timezone or sort choice | One selected value; avoid pretending it supports several choices | Existing select presentation and native value |
| Combobox / multi-picker | Find and select several employees | Search plus persistent selected names; don't clear selections when searching | Shared checkbox/input/button styling |
| Table / pagination | Review and export authorized results | Stable headers, whole-result totals and explicit page range | Server filtering and sorting before pagination |
| Tooltip | Supplemental explanations | Available on focus as well as hover; never hide essential instructions | Keep short and optional |
| Toast / sonner | Nonblocking completion feedback | Announce success once; errors requiring action remain visible | Reuse existing feedback instead of another notification library |
| Card | Group a meaningful task or metric | Avoid wrapping every heading or button in an ornamental card | Retain current page hierarchy |
| Badge | Concise factual status | Include text, not color alone; avoid contradictory duplicated labels | One label mapping for each context |
| Skeleton | Pending data inside its final layout | Reserve the actual control/table shape; avoid a separate temporary page | Existing layout, dimensions and headings |
| Empty | No authorized results / no matches | Explain why and offer a useful action; do not disguise errors as empty data | Distinguish access, filtering and loading failures |
| Sheet / drawer | Secondary detail on constrained screens | Visible dismissal and managed focus; don't force desktop tasks into extra overlays | Reuse existing responsive navigation conventions |
| Accordion / collapsible | Optional activity or advanced details | Descriptive trigger and expanded state; don't hide primary report scope | Native disclosure where established |

## 4. Interaction specifications

**Filtering:** editing criteria does not silently change an export. Apply resets to page one; Reset restores the documented defaults. A filter error preserves useful criteria and explains a retry. A maximum employee selection is stated when reached.

**Employee picker:** opening exposes a labelled search, selected names and checkboxes. Space toggles a focused checkbox. Tab moves through ordinary controls. Escape and Done close the picker and return focus to its summary. Closing does not apply a report; Apply does. Search and pagination operate on authorized options, not report rows.

**Data feedback:** pending requests disable duplicate work. Old responses cannot overwrite a newer filter request. Export uses the same authorization and applied filters as the table, with a clear limit rather than silent truncation. Keyboard focus must survive option updates and remain visible in both themes.

**Destructive actions:** use the existing confirmation pattern only where losing or cancelling data warrants it. Clearing a report filter is reversible and needs no confirmation. This project does not add delete actions.

## 5. Navigation and information architecture

Keep the existing client destinations: Today's attendance answers “what is happening now?”, History answers “what happened in this period?”, Employees answers “who can I view?”, and planning appears only with its existing permission. Keep account/theme controls separate from report criteria. Links retain real destinations and browser navigation behavior. Employee details retain a clear way back to the originating results.

Do not import desktop editing menus, Slack-style channel hierarchies, Notion document blocks or issue-tracker workflows merely because those products are familiar. The relevant transferable convention is predictable task organization, not their complete product structure.

## 6. First-time user experience

The first client screen should explain its purpose through its title, current project scope and usable defaults. A newcomer should be able to inspect a record and generate a report without completing a tutorial. Show an actionable access explanation when there are no assigned projects. Explain timezone/date boundaries beside the criteria. Use short contextual help for advanced comparisons and leave tutorials optional.

Validate with representative clients: ask them to find a known shift, select two employees, apply a date range, identify the timezone and export the result. Observe whether they can explain what the export includes without prompting. Record task completion, errors and unexpected behavior before deciding on a broader redesign.

## 7. Audit checklist

- [ ] Can a first-time client identify the current page and primary task?
- [ ] Are current project and employee selections visible and removable?
- [ ] Do search results preserve selected people outside the current search/page?
- [ ] Is Apply distinguishable from Refresh, Reset and Export?
- [ ] Do pagination, counts and all export formats use identical applied criteria?
- [ ] Are removed History labels absent without hiding records or hours?
- [ ] Do empty, unavailable and loading states differ truthfully?
- [ ] Can every interactive control be reached and operated by keyboard?
- [ ] Does focus remain visible, and return sensibly after closing a popup/dialog?
- [ ] Do both themes preserve text/status legibility without relying on color alone?
- [ ] Do narrower layouts preserve the same actions and reading order?
- [ ] Are permissions enforced on every request, not merely through hidden controls?

## 8. Prioritized implementation recommendations

| Priority | Observed client issue / recommendation | Scope |
| --- | --- | --- |
| Critical | Keep fresh project authorization and prevent mixed table/export filter snapshots | Preserve existing protections; test multi-selection |
| High | History shows unwanted status vocabulary | Part 4: presentation-only mapping and options cleanup |
| High | History has a single employee selector | Part 5: searchable persistent multi-selection, server-side combined totals and pagination |
| High | Local dates must match the chosen timezone | Part 3, separately deployed before this work |
| Medium | Dense filter rows and overlapping popup content need an authenticated viewport audit | Follow-up; no blind layout replacement in Parts 4–5 |
| Medium | Cross-page labels and empty states need consistency review | Use this checklist in a later scoped audit |
| Optional | Add shortcuts or breadcrumbs only when observed task structure warrants them | Requires evidence; not part of this implementation |

No typography, palette, global navigation or unrelated administrator/employee redesign is authorized by this research report. The concrete Parts 4–5 changes are tracked separately.
