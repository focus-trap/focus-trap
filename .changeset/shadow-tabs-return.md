---
'focus-trap': patch
---

Fix focus escaping the trap, with a `Cannot read properties of undefined (reading 'tabbableNodes')` error, when it leaves a control with a positive `tabindex` that is in a shadow root (with the `tabbableOptions.getShadowRoot` option).
