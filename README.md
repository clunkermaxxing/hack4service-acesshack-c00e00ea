# Announce

A dependency-free workbench for form fragments. It estimates what a screen reader is likely to announce for each control, lists deterministic accessibility findings, and applies only the label repairs it can justify from the markup. It is a prototype, not a submission-ready product.

## The risk being tested

The riskiest technical assumption is internal: **a small, tolerant, dependency-free HTML parser can model real-world form fragments faithfully enough to support safe, source-preserving repairs.**

This prototype tests that in the smallest useful loop:

1. Parse a fragment without a DOM, dependency or network call, recording source ranges.
2. Compute an estimated accessible name and announcement for each control.
3. Produce deterministic findings with line numbers and WCAG references.
4. Apply one narrow repair — associate an existing visible `<label>` immediately before an unnamed control — by inserting attributes, never by rewriting markup.
5. Undo restores the exact original string; reparsing the result is verified before it is shown.

The deliberately broken sample exercises a placeholder-only field, an unassociated visible label, duplicate ids, ungrouped radios, an unlabelled consent checkbox and a button without an explicit type. Only the unassociated email label is auto-fixable, which is the honest outcome.

## Run

```sh
# Node 24, no install step, no dependencies
PORT=4173 node server.mjs
# open http://localhost:4173
```

`server.mjs` binds `0.0.0.0` (not loopback) and reads `PORT` with a 4173 fallback. The app is static; analysis happens in the tab. There is no `DATA_DIR` use and no persistence.

Tests:

```sh
npm test        # node --test
```

## What the code and fixtures are designed to show

These are design guarantees backed by tests, not executed results in this environment.

- The tokenizer handles quoted/unquoted/boolean attributes, entities, comments, doctypes, void elements, self-closing syntax, raw `script`/`style`/`template` content, textarea content, duplicate attributes (first wins), unclosed elements and stray closing tags, with source ranges retained.
- Accessible-name precedence is implemented for `aria-labelledby`, `aria-label`, for-associated labels, wrapping labels, button text, submit/reset defaults, `alt`, `title` and placeholder fallback. Hidden `aria-labelledby` targets and hidden button text are skipped.
- Findings are ordered by severity then document order, deduplicated, and include line/snippet evidence. A known-valid fixture produces zero findings; the broken fixture produces exactly six.
- The label repair is idempotent, refuses to invent label text, never reaches past a control for a label, preserves unrelated bytes, generates a collision-free id when needed, and keeps each label/id pair atomic (both insertions are computed before either is kept).
- Source is always rendered with `textContent`; scripts and styles are stripped from analysis and never injected. The page has a skip link and an honest "Live services: none" status.
- Contract tests check that shipped modules contain no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` or `EventSource`, and that the app does not persist fragments.

## What still needs a live test

This prototype was authored in an environment with no shell and no browser. Nothing below has been executed by the author; treat it as a validation plan, not a claim of passing results.

- Run `npm test` and require every test to pass.
- Run Chromium at 1280×800, 390×844 and 320×640; complete the sample journey with keyboard only, check visible focus, tab order, live-region messages and no horizontal page scroll at 320 px.
- Check 200% and 400% zoom reflow, text-spacing override, forced-colors mode and reduced motion.
- Spot-check the repaired sample with NVDA or VoiceOver. Announcement strings are estimates from a documented subset, not screen-reader parity. If no screen reader is available, record that gap.
- Try malformed real-world fragments (unclosed `<p>`, nested labels, `<select>` with `<option>`, `<template>` wrappers) and compare associations with a real DOM. The parser is intentionally tolerant, not spec-complete.
- Capture the submission screenshots (desktop findings, before/after announcement, mobile panel, keyboard focus). No screenshots are included in this prototype.

## Scope

Checked: visible label and association, placeholder-only names, duplicate ids, radio/checkbox grouping with `fieldset`/`legend`, required state in announcements, `aria-describedby`/`aria-errormessage`/`aria-labelledby` references, orphan labels, button type, and control type/role naming.

Explicitly not checked: JavaScript behavior, visual layout, color contrast, motion, authentication flows, full-page landmarks/headings, CSS from external stylesheets, or whether label wording is meaningful. This is not a compliance certificate.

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

## Files

| Path | Role |
| --- | --- |
| `src/parser.mjs` | Tolerant tokenizer/tree builder with source ranges and recovery notes |
| `src/accname.mjs` | Accessible-name estimate, roles, group label, announcement string |
| `src/findings.mjs` | Deterministic checks, severity and evidence |
| `src/repair.mjs` | Minimal attribute-insertion repair with reparse verification |
| `src/sample.mjs` | Broken fixture and valid fixture, clearly sample data |
| `src/text.mjs` | Whitespace, HTML and attribute escaping |
| `app.js` | Local UI: source, findings, before/after announcements, changelog, undo |
| `boot.js` | Explains the local-server step if the page is opened as a file |
| `server.mjs` | Static Node server on `0.0.0.0:$PORT`, CSP, no writes |
| `test/*.test.mjs` | Parser, accname, findings, repair and contract tests |
