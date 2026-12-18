# Announce

Announce is a dependency-free workbench for reviewing an HTML form fragment. It estimates what a screen reader is likely to announce for each control, lists deterministic accessibility findings with line numbers, and applies only the label associations it can justify from the markup. The analysis runs entirely in the browser: no external requests, no analytics, and no fragment leaves the tab. It was built for **Hack4Service: AcessHack**.

## Run it

Requires Node 24. There is no install step, build step, or runtime dependency.

```sh
PORT=4173 node server.mjs
# open http://localhost:4173
```

`npm start` runs the same command. Open the HTTP URL rather than `index.html` directly: the ES modules need an HTTP origin, and `boot.js` shows that instruction if someone uses `file://`.

### Environment

| Name | Required | Use |
| --- | --- | --- |
| `PORT` | No | HTTP port. Defaults to `4173`. The server binds `0.0.0.0`. |
| `DATA_DIR` | No | Intentionally unused. Announce persists no state and never reads or writes this path. |

No API keys, tokens, accounts, or credentials are needed. The server serves `GET` and `HEAD` only, sends a content security policy with `connect-src 'none'`, and writes nothing.

## What it does

1. Choose **Try the broken sample**, paste a fragment, or upload an `.html`/`.txt` file up to 200 KB.
2. Read the source with line numbers, ranked findings, and an estimated announcement for every visible control.
3. Apply the safe repairs. The sample changes from 8 findings to 7; the email field goes from `Unlabelled edit, required.` to `Email address, edit, required.`
4. Undo restores the exact original string. Copy the current fragment, or download the fragment and a separate changelog as files.

The broken sample is clearly labelled sample data, not live data. It covers a placeholder-only name, an unassociated visible label, a duplicate id, ungrouped radios, an unlabelled consent checkbox, an unassociated error message, and a button without an explicit type. Only the email label can be connected automatically, which is the honest outcome.

### Checks

- Missing accessible names, placeholder-only names, and visible labels that name no control.
- Label association, duplicate ids, wrapping-label limits, and `for` targets that are missing, empty, or not labelable.
- `fieldset`/`legend` grouping for radio and checkbox groups.
- Dangling `aria-labelledby`, `aria-describedby`, and `aria-errormessage` references.
- An adjacent `role="alert"` or assertive message the control does not reference.
- Hidden controls and hidden label subtrees, which are skipped.
- Buttons without an explicit `type`.
- Required, read-only, disabled, and invalid state in the announcement estimate.

Not checked: JavaScript behavior, visual layout, color contrast, motion, authentication flows, full-page landmarks and headings, or CSS from external stylesheets. This is not a compliance certificate.

### Repair policy

A label is auto-connected only when it is visible, sits immediately before an unnamed control, has no `for` attribute at all, does not wrap another control, and the control's id (if any) resolves back to that control. Announce inserts the smallest possible attributes, never invents label text, and reparses and rechecks the result before showing it. If an association does not resolve, the whole batch is refused. Everything else stays marked **Needs a human decision**.

The parser is tolerant, not spec-complete. Source is rendered with `textContent`; `script`, `style`, and `template` content is stripped from analysis. Repairs preserve unrelated bytes, so the export is **not a sanitizer**: unsafe attributes already present in the input remain in the downloaded file. Sanitize untrusted markup separately before publishing it.

## Tests

```sh
npm test
node --test test/journey.test.mjs
node --test test/server.test.mjs
```

The suite uses only `node:test` and Node 24 built-ins. It covers parser recovery and line indexing, accessible-name precedence and duplicate-id limits, finding severity and deduplication, repair safety and post-repair verification, the sample journey, DOM-free session transitions, loopback HTTP behavior on an ephemeral port, and contract checks for no client network calls, no persistence, and the required offline notice. The server tests bind `127.0.0.1` only; the production server binds `0.0.0.0`.

Run the tests before deploying. They do not replace a browser matrix or a screen-reader check.

## Offline behavior and adapters

No adapter is provisioned, so none is implemented or simulated. There is no `/__observer/api/...` endpoint, no key field, and no placeholder weather or repository data. The home screen states **Live services: none** and **No credentials are configured**, then explains the local setup.

If a future build enables an adapter, it must live outside the analysis path, fail honestly when unavailable, keep credentials server-side, and never pass a fragment to it:

- **Open-Meteo** would return current `temperature_2m` and `precipitation` only. Attribute Open-Meteo and use it noncommercially: <https://open-meteo.com/en/docs>.
- **GitHub** would return public repository metadata (`name`, `description`, stars, language, issues) only. It is not an accessibility signal: <https://docs.github.com/en/rest/repos/repos>.

## Limitations

- Announcement strings are estimates from a documented subset of the accessible-name rules, not NVDA, JAWS, or VoiceOver output.
- The parser handles common form fragments but can disagree with a browser on malformed nesting; it reports recovery notes where it can.
- Only the checks above run. Visual and behavioral accessibility still need manual review in a real browser with assistive technology.
- There is no persistence, account, collaboration, or server-side analysis. A fragment lives only in the open tab.
- No automated repair is attempted where the label text or the intended error association would have to be invented.

## Submission status

| Artifact | Status |
| --- | --- |
| Event | [Hack4Service: AcessHack](https://hack4service-neurohack.devpost.com/) |
| Source | [github.com/clunkermaxxing/hack4service-acesshack-c00e00ea](https://github.com/clunkermaxxing/hack4service-acesshack-c00e00ea) |
| Public app | Not stored in this repository. `npm start` serves the same build locally. |
| Screenshots | None bundled. |
| Video | Optional; none bundled. |

## Attribution

The interface and analysis code are original. No third-party JavaScript, CSS, fonts, or icon packages are bundled. The checkmark icon geometry follows the [Tabler Icons](https://tabler.io/icons) 24×24 grid with a 2 px stroke (MIT). Open-Meteo and GitHub are named only to document adapters that are deliberately not enabled; their terms and licences apply if they are added later. AI coding assistance was used during development; the shipped app contains no model and makes no model calls.
