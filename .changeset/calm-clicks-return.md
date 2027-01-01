---
'focus-trap': patch
---

Fix `onPostDeactivate` being called synchronously, instead of one frame later, when `returnFocus` is `false` and `delayReturnFocus` is `true` (default). Since v8.2.0, focus set by `onPostDeactivate` was lost when the trap was deactivated by an outside click.
