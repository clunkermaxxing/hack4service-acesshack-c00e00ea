# Announce

A dependency-free workbench for form fragments. It estimates what a screen reader is likely to announce for each control, lists deterministic accessibility findings, and applies only the label repairs it can justify from the markup. It is a working prototype: the full sample → findings → repair → undo → export journey runs in the browser, and nothing has been published or submitted.

## The risk being tested

The riskiest technical assumption is internal: **a small, tolerant, dependency-free HTML parser can model real-world form fragments faithfully enough to support safe, source-preserving repairs.**

This prototype tests that in the smallest useful loop:

1. Parse a fragment without a DOM, dependency or network call, recording source ranges.
2. Compute an estimated accessible name and announcement for each control.
3. Produce deterministic findings with line numbers and WCAG references.
4. Apply one narrow repair — associate an existing visible `<label>` immediately before an unnamed control — by inserting attributes, never by rewriting markup.
5. Undo restores the exact original string; reparsing the result is verified before it is shown.

The deliberately broken sample exercises a placeholder-only field, an unassociated visible label, duplicate ids (the second phone input loses its name because a `for` label resolves only to the first id), ungrouped radios, an unlabelled consent checkbox, an unassociated consent error and a button without an explicit type. Only the unassociated email label is auto-fixable, which is the honest outcome.

## Run

```sh
# Node 24, no install step, no dependencies
PORT=4173 node server.mjs
# open http://localhost:4173
```

`server.mjs` binds `0.0.0.0` (not loopback) and reads `PORT` with a 4173 fallback. The app is static; analysis happens in the tab. There is no `DATA_DIR` use and no persistence: the fragment lives only in the current tab, and export is a local Blob download. `DATA_DIR` is intentionally unused because no state outlives the page.

Tests use only Node 24 built-ins, need no credentials and make no external network calls. The HTTP integration test binds an ephemeral port on loopback only:

```sh
npm test                            # every suite
node --test test/journey.test.mjs   # sample → repair → re-check → undo facts
node --test test/repair.test.mjs    # repair safety and byte preservation
```

The suite covers parser recovery and line indexing, accessible-name precedence and duplicate-id limits, finding severity and dedup, repair safety and post-repair verification, the end-to-end journey facts, the DOM-free session transitions app.js calls, a loopback HTTP integration test, and contract checks that shipped files make no network calls and persist nothing.

## What the code and fixtures are designed to show

Each behavior below has a `node:test` case in this tree; run the commands above to reproduce them. The current tree has not been executed in this session, so treat the cases as declarations until a run is recorded.

- The tokenizer handles quoted/unquoted/boolean attributes, entities, comments, doctypes, void elements, self-closing syntax, raw `script`/`style`/`template` content, textarea content, duplicate attributes (first wins), unclosed elements and stray closing tags, with source ranges retained.
- Accessible-name precedence is implemented for `aria-labelledby`, `aria-label`, for-associated labels, wrapping labels, button text, submit/reset defaults, `alt`, `title` and placeholder fallback. Hidden `aria-labelledby` targets and hidden button text are skipped. A `for` label names only the first element with that id, and only if that element is the control; a later duplicate id does not inherit the name. A label with a `for` attribute is never treated as a wrapping label, and a wrapping label names only its first labelable descendant.
- Controls hidden by themselves or any ancestor (`hidden`, `aria-hidden="true"`, inline `display:none`/`visibility:hidden`) are left out of the control list and finding set rather than offered as repairs.
- Findings are ordered by severity then document order, deduplicated, and include line/snippet evidence. A known-valid fixture produces zero findings; the broken fixture produces exactly eight: three critical missing names, a placeholder-only name, a duplicate id, an ungrouped radio pair, an unassociated adjacent error and a button without a type. Line numbers come from a precomputed line-start table and binary search, not a per-finding scan.
- The label repair is idempotent, refuses to invent label text, never reaches past a control for a label, preserves unrelated bytes, generates a collision-free id when needed, and keeps each label/id pair atomic (both insertions are computed before either is kept). A label is eligible only when it is visible, has no `for` attribute at all (an empty `for=""` and a bare `for` both count as present), does not already name another control, and the control's id (if any) resolves back to that control. After reparse, the repair is accepted only if the targeted control now has a label-derived name and its missing-name finding is gone; otherwise the whole batch is refused. A hidden label, a label wrapping another control and an ambiguous duplicate id all stay manual, with tests for each.
- Orphan labels are reported when `for` points to a missing id, to a non-labelable element such as a `<div>`, or to an empty id, and when a label with no `for` neither wraps a labelable control nor immediately precedes one. An adjacent `role="alert"` or assertive live region that the control does not reference is reported as an unassociated error; the association stays manual because the control may still need a name first.
- Source is always rendered with `textContent`; scripts and styles are stripped from analysis and never injected. The page has a skip link and an honest "Live services: none" status.
- Contract tests check that shipped modules contain no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` or `EventSource`, and that the app does not persist fragments.

## Validation status

The current tree contains the parser, name, finding, repair, journey, session, server and contract test files, including a loopback HTTP integration test on an ephemeral port and DOM-free tests of the state transitions app.js calls. **No test run has been recorded for this tree.** The earlier prototype checkpoint ran green before the build and polish edits; that result is history, not evidence for the current source. This repair session had no shell and no browser, so every change below was traced against the source but not executed. Re-run the commands above before submitting. The remaining gates:

- Run `npm test`; require every case to pass, including the new server and session suites.
- In Chromium at 1280×800, 390×844 and 320×640, complete the sample journey with the keyboard only: load the sample, apply, undo, switch panels below 56 rem, copy and download. Check visible focus at each step, the polite live-region message, and no horizontal page scroll at 320 px.
- Check 200% and 400% zoom reflow, the text-spacing override, forced-colors mode and `prefers-reduced-motion`.
- Spot-check the repaired sample with NVDA or VoiceOver. Announcement strings are estimates from a documented subset, not screen-reader parity. Record the gap if no screen reader is available.
- Try malformed real-world fragments (unclosed `<p>`, nested labels, `<select>` with `<option>`, `<template>` wrappers) and compare associations with a real DOM. The parser is intentionally tolerant, not spec-complete.
- Capture the submission screenshots (desktop findings, before/after announcement, mobile panel, keyboard focus). No screenshots are included.

## Scope

Checked: visible label and association (including duplicate-id resolution and wrapping-label limits), placeholder-only names, duplicate ids, radio/checkbox grouping with `fieldset`/`legend`, required state in announcements, `aria-describedby`/`aria-errormessage`/`aria-labelledby` references, orphan labels whose target is missing, empty or non-labelable, labels that name no control, an adjacent `role="alert"`/assertive message the control does not reference, hidden controls and hidden ancestors, button type, and control type/role naming.

Explicitly not checked: JavaScript behavior, visual layout, color contrast, motion, authentication flows, full-page landmarks/headings, CSS from external stylesheets, whether label wording is meaningful, or whether an error message that is not an adjacent alert belongs to a control. This is not a compliance certificate.

The parser strips `script`, `style` and `template` content, ignores comments, caps input at 200 KB, and reports recovery notes. It does not render user HTML anywhere. Repairs preserve the rest of the fragment as written, so the export is not a sanitizer: inline event handlers or unsafe attributes in the input remain in the downloaded file, though this app never executes them. Run a separate sanitizer before publishing untrusted markup.

## Offline behavior and credentials

No credentials are required or configured. The home screen says this directly and includes setup instructions instead of a fake connection status. With the network disabled, the sample, analysis, repair, undo, copy and download all still work; the download is a local Blob.

Nothing is uploaded. Fragments stay in the page; there is no `localStorage`, `sessionStorage`, IndexedDB or server-side storage.

## Adapters: deliberately off

No adapter was provisioned. The offered weather and GitHub adapters are **not implemented and not simulated**. No `/__observer/api/...` endpoint exists for this project, so there is nothing to call and no key or token to configure.

- Weather (Open-Meteo) would return only current `temperature_2m` and precipitation, which is too thin to support credible health guidance. If enabled later, it must be attributed to Open-Meteo and used noncommercially; official docs: <https://open-meteo.com/en/docs> (the `current` parameter and the non-commercial licence are documented there).
- GitHub would return only public repository metadata, which cannot substantiate an accessibility claim about a repository. Official docs: <https://docs.github.com/en/rest/repos/repos>; `GET /repos/{owner}/{repo}` returns `name`, `description`, `stargazers_count`, `language` and `open_issues_count`, not an accessibility signal.

The runtime contract allows at most 30 calls per event per adapter per hour, but this app makes zero. Any future adapter must live outside the analysis path, fail honestly when unavailable, keep credentials server-side, and never pass private fragments. Hosted apps have no outbound network, so an adapter would need its own provisioned endpoint and a live test; it must not be faked in offline checks.

Checked against the official docs on 2026-12-13: Open-Meteo's `current` parameter accepts `temperature_2m` and `precipitation`, and GitHub's `GET /repos/{owner}/{repo}` returns `name`, `description`, `stargazers_count`, `language` and `open_issues_count`. The app still makes no request to either service.

No integration was faked. There is no placeholder weather, star count, key field or "connected" badge.

## Design traceability

Relevant sources inspected in the planning step and used as constraints, not copied assets:

- <https://ui-skills.com/playbook/label-every-form-field> — inspected; "Use a visible label. Do not use placeholder text as the only label." This is the sample's first finding and the repair boundary.
- <https://good-css.com> — inspected technique list; informed the reset, logical properties, OKLCH tokens, `light-dark()` and fluid type. Implementation is original.
- <https://interfacelineage.com> — landing inspected; informed "Honest vs Theater Progress" (explicit live/offline status) and "Grace-Window Undo" (immediate undo instead of a confirmation dialog).
- <https://tabler.io/icons> — inspected; the inline icon follows the MIT-licensed 24×24 grid with a 2 px stroke. No package dependency.
- <https://ui.shadcn.com>, <https://collectui.com>, <https://designsystemchecklist.com> — not inspected in planning; no code, theme or assets taken.
- Valley Sans — fetch returned no content during planning, so it is not bundled or hotlinked; the app uses a system stack.

The interface is an original calm-paper workbench: three panes on desktop, a segmented single-column view below 56 rem, severity conveyed by text plus color, 44 px minimum targets, 3 px focus rings, reduced-motion and forced-colors handling.

The polish pass made five evidence-led changes without touching the tokens or the analysis path:

- **Hierarchy.** The honest status claim (`Live services: none.`) now carries ink weight while the rest of the line stays muted; the summary count uses tabular figures; the home error callout gets breathing room.
- **Interaction states.** Hover rules are gated behind `(hover: hover)` and `:not(:disabled)`, so a tapped or disabled button does not keep a hover colour. Pressed buttons and tabs move 1 px for 120 ms; tabs also gained a hover state and `touch-action: manipulation`.
- **Type.** Prose blocks use `text-wrap: pretty`; source and paste surfaces set `tab-size: 2`; the source pane contains overscroll.
- **Keyboard.** The panel switcher gains Home/End in addition to the arrow keys, announces the newly shown panel, and every tab now carries `aria-controls` pointing at a real pane. Focused controls in the workbench keep a `scroll-margin-block-start` so the sticky switcher never covers them. "Setup & scope" now scrolls the setup section it focuses instead of the top of the hero.
- **Narrow screens.** Tabs size to their labels and wrap instead of forcing a fixed two-row grid at 26 rem; the switcher is sticky below 56 rem; at 320 px the workbench puts the primary action on its own row and the two secondary buttons underneath.

The interaction, keyboard and narrow-screen changes map to the planned focus-ring, touch-target and form-field checks at <https://ui-skills.com/playbook/show-visible-focus-rings>, <https://ui-skills.com/playbook/use-large-touch-targets> and <https://ui-skills.com/playbook/label-every-form-field> (index entries observed on the inspected playbook; the first two pages were not opened), plus the focus/keyboard portion of <https://ui-skills.com/skills/jakubkrehel/better-accessibility> and the honest-state pattern at <https://interfacelineage.com>. The `hover: hover`, `text-wrap: pretty`, `tab-size`, `overflow` and wrap-based switcher are implementation inferences, not claims about those pages. No reference assets were copied. No browser render was available this session, so none of these states is visually verified.

## Submission deliverables (not complete)

| Item | Status |
| --- | --- |
| Public project URL | Not deployed. No live URL exists in this tree; deploying and confirming `0.0.0.0`/`PORT` behavior is an external step this role did not take. |
| Description | This README plus the in-app scope and offline copy. |
| Three screenshots | Missing. The workbench, before/after announcement, and 320 px/keyboard states have not been captured. |
| Tech stack | Node 24 built-ins; dependency-free HTML/CSS/ES modules; `node:test`; no runtime packages. |
| Source link | This repository. No public remote URL is recorded here. |
| Video (optional) | Not recorded. |

Do not fill these with invented links or images. The honest state is "built, not yet packaged."

## Files

| Path | Role |
| --- | --- |
| `src/parser.mjs` | Tolerant tokenizer/tree builder with source ranges, recovery notes and a line-start index |
| `src/accname.mjs` | Accessible-name estimate, roles, group label, announcement string |
| `src/findings.mjs` | Deterministic checks, severity and evidence |
| `src/repair.mjs` | Minimal attribute-insertion repair with post-repair association verification |
| `src/sample.mjs` | Broken fixture and valid fixture, clearly sample data |
| `src/session.mjs` | DOM-free load, apply, stop and undo state transitions used by app.js |
| `src/text.mjs` | Whitespace, HTML and attribute escaping |
| `app.js` | Local UI: source, findings, before/after announcements, changelog, undo |
| `boot.js` | Explains the local-server step if the page is opened as a file |
| `server.mjs` | Static Node server on `0.0.0.0:$PORT`, CSP, no writes, exported handler for tests |
| `test/journey.test.mjs` | End-to-end sample → repair → re-check → undo facts |
| `test/session.test.mjs` | The same journey through the state module app.js calls |
| `test/server.test.mjs` | Loopback GET/HEAD/405/traversal/CSP checks on an ephemeral port |
| `test/*.test.mjs` | Parser, accname, findings, repair, journey, session, server and contract tests |
