---
'focus-trap': patch
---

Treat `false` lifecycle callback overrides as no-ops, as documented, instead of throwing. The typings now also accept `false` and `null` for lifecycle callbacks.
