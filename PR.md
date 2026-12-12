# Fix: move focus to tab-order neighbor when focused node is removed (#1347)

**Issue:** https://github.com/focus-trap/focus-trap/issues/1347
**Branch:** `fix/1347-dom-removal-focus-neighbor`
**Commit:** `ea73bd5`
**Patch:** `0001-fix-move-focus-to-tab-order-neighbor-when-focused-no.patch`

## Problem

When the focused node was removed from the DOM inside an active trap, `checkDomRemoval()` restored focus to the trap's **first** tabbable node. Natively, the browser remembers the removal position, so the next Tab goes to the node that **followed** the removed one in tab order. The existing Cypress test even asserted the recovery-to-first behavior.

## Fix (`index.js`)

- New `findNextTabbableNodeAfterRemoval(removedNode)`: flattens the current (pre-removal) `state.tabbableGroups` into tab order, locates the removed node, and returns the next **still-connected** tabbable node (searching forward first, wrapping around). Nodes removed in the same mutation batch are skipped.
- `checkDomRemoval()` now resolves that neighbor **before** `updateTabbableNodes()` (afterwards the removed node is gone from the groups and its position is unknowable), then focuses it if still connected. Otherwise it falls back to the old `getInitialFocusNode()` behavior.

## Tests

- `test/suites/document.test.js`: two new Jest cases — removing the focused middle node focuses the next tabbable node; removing an ancestor subtree containing the focused node does the same. Both fail on master, pass with the fix.
- `cypress/e2e/focus-trap-demo.cy.js`: updated the "removing elements" demo expectations from first-element recovery to tab-order neighbor (`remove parent` button, then `deactivate trap` button).

## Verification

- `npx jest --maxWorkers=2`: **82 passed** (7 suites; 80 baseline + 2 new)
- `npx tsc`: pass
- `npm run lint`: pass
- `npm run format:check`: pass
- Targeted Cypress spec under `xvfb-run -a` (Chrome headless): **1 passing** for the updated "traps focus even when focused element is removed" test.

## Caveats

- If the focused node is not tabbable (e.g. `tabindex="-1"`), its neighbor can't be resolved; the previous initial-focus fallback applies.
- If a focus event handler refreshes tabbable state before the MutationObserver callback (only possible with positive-tabindex nodes in the trap), the pre-removal position may already be lost; this rare edge case falls back to old behavior.
- Only the targeted Cypress test was run, not the full e2e suite.
