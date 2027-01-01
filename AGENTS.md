# AGENTS.md

Guidance for AI coding agents working in this repository. See [README.md](README.md) for the full public API.

## Project overview

focus-trap is a small, framework-agnostic JavaScript library that traps keyboard focus within one or more DOM containers. Its only runtime dependency is [tabbable](https://github.com/focus-trap/tabbable), which decides what is tabbable/focusable and in what order. A bug in that decision usually belongs in tabbable, not here.

| Path | Purpose |
| --- | --- |
| `index.js` | The entire library source (ESM) |
| `index.d.ts` | Hand-written public typings |
| `test/` | Jest unit tests (`suites/`), type tests (`types/`), DOM fixtures, and setup |
| `cypress/e2e/` | Cypress E2E specs |
| `docs/` | Published demo site, also the page E2E specs run against |
| `docs/js/` | Demo source, one file per demo |
| `docs/demo-bundle.js`, `.js.map` | Generated from `docs/js/` and `index.js`, but **committed** |
| `docs/demo-bundle-cypress.*`, `dist/` | Generated and git-ignored |

## Preparing a change

1. **Before you start,** read [CONTRIBUTING.md](CONTRIBUTING.md) and the checklist in the [PR template](.github/pull_request_template.md). They are the source of truth for what a change must include.
2. **While making the change,** work through every checklist item that applies to it.
3. **Before opening the PR,** confirm that each applicable item is met. If one isn't, say which and why in the PR description. Keep the checklist in the PR.

> 🔺 The source is JavaScript only, and the typings in `index.d.ts` are maintained separately, by hand. ALWAYS update them if your change affects them, and keep the APIs described in the README in sync too. Nothing checks this for you: `test:types` only confirms that the typings are valid and accept the usage in `test/types/`, not that they match `index.js`. To cover more usage, add to the type tests there, and list any new file in `files` in [tsconfig.json](tsconfig.json), or it won't be checked.

## Commands

```sh
npm ci                  # install; also runs a full build via `prepare`
npm start               # demo site with live reload at http://localhost:9966
npm run format          # write formatting (does not cover Markdown)
npm run format:check
npm run lint
npm run test:unit       # Jest
npm run test:types      # tsc on index.d.ts and the type tests in test/types/
npm run test:e2e:chrome # headless Cypress; starts its own demo server
npm run build           # dist/: ESM, CJS, and UMD, each with a minified variant
npm run demo-bundle     # regenerate docs/demo-bundle.js and its source map
npm test                # format:check, lint, unit with coverage, types, E2E in Chrome
```

Narrower runs:

```sh
# one Jest file, or tests matching a name
npm run test:unit -- test/suites/basic.test.js
npm run test:unit -- -t 'part of the test name'

# E2E in another browser, then interactively (you choose the browser)
CYPRESS_BROWSER=firefox npm run test:e2e
CYPRESS_BROWSER=chrome npm run test:e2e:dev

# one Cypress spec
CYPRESS_BROWSER=chrome npx start-server-and-test start:cypress http://localhost:9966 'cypress run --browser chrome --headless --spec cypress/e2e/document.cy.js'
```

CI runs `format:check`, `lint`, `test:unit`, `test:types`, and `build`, plus the E2E specs in both Chrome and Firefox. Before finishing a source change, run `npm test` and `npm run build`.

## Architecture

`createFocusTrap(containers, options)` returns a trap whose private `state` lives in a closure. These are the parts that are easy to break:

- **Trap stack:** Only the trap at the top of the stack listens for events. Activating a trap auto-pauses the one below it; deactivating it auto-unpauses that one, unless it was paused manually with `pause()`. The default stack is a module-level array shared by all traps; the `trapStack` option replaces it.
- **Cross-trap methods:** Traps on a stack call each other's non-enumerable `_`-prefixed methods. A shared `trapStack` may hold traps from an older copy of the library, so call any newly added one with optional chaining, as with `_setSubtreeIsolation?.()`.
- **Activation order:** find tabbable nodes, `onActivate`, wait for `checkCanFocusTrap`, join the stack (pausing the previous trap), set initial focus, isolate subtrees, `onPostActivate`. With `checkCanFocusTrap`, tabbable nodes are found after it settles instead. Isolation must follow initial focus, or browsers complain about hiding the focused element.
- **Deactivation order:** remove isolation and listeners, leave the stack (unpausing the previous trap), `onDeactivate`, wait for `checkCanReturnFocus`, return focus, `onPostDeactivate`.
- **Sync versus async:** Delays come only from `delayInitialFocus` and `delayReturnFocus` (both default to `true`) and the `checkCan*` promises, which proceed even if rejected. With none of them in play, every callback must fire synchronously.
- **Cancellation:** User callbacks, focus handlers, and pending promises or timers can pause, deactivate, or reactivate a trap midway. After any of them, recheck ownership using the existing tokens (`state.activation`, `state.unpausing`, `state.delayInitialFocusTimer`, `documentInteractions`, `pendingIsolation`), not just `state.active`.
- **Tab handling:** The browser moves focus natively within a container. The library steps in only at container edges, for custom `isKeyForward`/`isKeyBackward` keys, or to pull escaped focus back in. Tabbable nodes are recomputed on every navigation key.
- **Listener phases:** Listeners are on the document in the capture phase, except the Escape `keydown` listener, which uses the bubble phase so that page code can cancel the event first and `escapeDeactivates` can check for that.
- **Node removal:** A `MutationObserver` on the containers moves focus back to the initial focus node if the focused node is removed.
- **Shadow DOM and iframes:** Use the configured `doc`, never the global `document`. Resolve event targets with `getActualTarget()` and the focused element with `getActiveElement()`.
- **Hard limits:** Positive `tabindex` values throw in multi-container traps. A trap with no tabbable node throws unless `fallbackFocus` resolves to one.

## Testing

Use both layers for behavior changes:

- **Jest (`test/suites/`)** runs in jsdom, which has no layout and incomplete focus behavior. Use it for lifecycle ordering, callbacks, cancellation, and subtree isolation. Traps need `tabbableOptions: { displayCheck: 'none' }`, or tabbable treats every node as hidden. Deactivate traps after each test, or give them their own `trapStack`, since the default stack outlives the test.
- **Cypress (`cypress/e2e/`)** covers real browser focus, clicks, and tabbing. `focus-trap-demo.cy.js` drives the demos. The other specs import `index.js` directly and build their own DOM in the visited page, which suits regressions that don't merit a public demo.

Cypress's `.tab()` command is vendored in `cypress/support/tab-command/` and only simulates the key. It computes the next element from the chained subject, not from what is actually focused.

To add a demo, create `docs/js/<name>.js`, require it in [docs/js/index.js](docs/js/index.js), and add its markup to `docs/index.html`.

### Manually tested demos

Some demos can't be fully automated, mainly because Cypress lacks proper tabbing support. They're marked `TEST MANUALLY` in [docs/js/index.js](docs/js/index.js), where the comments give each demo's URL and any specific checks.

> 🔺 If you change code, ALWAYS test **all** of these demos in a real browser, even if your change seems unrelated to them.

1. Use whatever browser automation MCP you have, such as one for Chrome. If you have none, ask the user to install one so that the demos can be checked.
2. Serve the demos with `npm start`, not `start:cypress`, which leaves out the iframe demo.
3. In each demo, activate the trap, then go all the way around it in both directions, checking which element has focus after each key. Send real Tab and Shift+Tab key presses through the MCP: events dispatched by page script don't move focus. For focus inside an open shadow root, follow `shadowRoot.activeElement`; a closed one only shows its host.
4. Deactivate the trap and check that focus returns to where the demo says it should, or to the button that activated it. The iframe demo is an exception: its trap only tracks focus inside the iframe, so focus doesn't return to the button in the parent page.
5. Stop the server, then rebuild or restore the demo bundle (see [Gotchas](#gotchas)).

If the demos still can't be tested, say so in bold in the PR description: `**🔺 The manually tested demos could not be tested.**` The only exception is if the user tells you that they tested the demos themselves. Never claim that they were tested otherwise.

Repeating the checks in Safari is worthwhile where it's available, since Cypress doesn't cover it, but isn't required.

### Downstream check: focus-trap-react

[focus-trap-react](https://github.com/focus-trap/focus-trap-react) depends on this library. If you change `index.js` or `index.d.ts`, verify that you don't break it before opening the PR. Run this from the root of this repo:

```sh
(
  set -e
  FOCUS_TRAP=$(pwd)
  WORK=$(mktemp -d "${TMPDIR:-/tmp}/focus-trap-XXXXXX")
  npm pack --pack-destination "$WORK" # builds dist/ first, via the `prepare` script
  cd "$WORK"
  git clone --depth 1 https://github.com/focus-trap/focus-trap-react.git
  cd focus-trap-react
  npm ci
  npm install --no-save "$WORK"/focus-trap-*.tgz

  # confirm that your build is installed, and is the only copy
  cmp node_modules/focus-trap/dist/focus-trap.js "$FOCUS_TRAP/dist/focus-trap.js"
  cmp node_modules/focus-trap/dist/focus-trap.esm.js "$FOCUS_TRAP/dist/focus-trap.esm.js"
  test "$(find node_modules -type d -path '*node_modules/focus-trap' | wc -l)" -eq 1

  npm run test:types
  npm run test:unit

  # E2E tests here and there share this port, and would load whatever is on it
  while curl -s -o /dev/null http://localhost:9966; do
    echo "Waiting for port 9966 to be free"
    sleep 5
  done
  npm run test:e2e:chrome # rebuilds dist/ and the demo that the specs load
  echo "Downstream check passed. Delete $WORK when done."
)
```

Don't run `npm ci` or `npm install` again in the clone, as that puts the published focus-trap back. If a check fails, run it in a fresh clone without your build to see whether it already fails there.

Give the result in the PR description. If you couldn't run the check, say so and why. If the break is intentional or needs a change in focus-trap-react, raise it with the user before going further.

## Code conventions

- **Browser support** is broad (see [Browser Support](README.md#browser-support)). Babel transpiles syntax but adds no polyfills, so new Web APIs need deep support, including in Safari, or a guard.
- Lint rejects comments that start with `DEBUG`, `FIXME`, or `HACK`.

## Changesets and releases

- Changeset text becomes the changelog entry, so write it for library users.
- Never edit `CHANGELOG.md` or the package version by hand. On `master`, the release workflow opens a version PR from pending changesets, and publishes to npm once that is merged. Don't run `npm run release`.

## Gotchas

- **Commit the demo bundle:** After changing `index.js`, `docs/js/`, or the installed `tabbable` version, run `npm run demo-bundle` and commit both `docs/demo-bundle.js` and `docs/demo-bundle.js.map`. CI doesn't check that they're current.
- **Don't commit the bundle that `npm start` writes:** It overwrites the same two files with a live-reload build. Run `npm run demo-bundle` afterward, or restore them if nothing in the bundle changed.
- **Choose the browser on the command line:** `start:cypress`, `test:e2e`, and `test:e2e:dev` expect you to set `CYPRESS_BROWSER`, as in the examples above. The scripts deliberately don't pick one for you. If it's unset, the server rebuilds `docs/demo-bundle.js` instead of the `demo-bundle-cypress.js` that the specs load, so they fail or run against a stale bundle.
- **Free port 9966** before running E2E tests. If another server is already there, such as `npm start`, the specs may run against it.
- **tabbable is external in every build**, minified ones included. UMD users must load it before focus-trap.
- **Safari and Firefox on macOS** skip some controls when tabbing unless keyboard navigation is enabled in the system settings. Safari also needs its own "Press Tab to highlight each item on a webpage" setting.
