---
'focus-trap': patch
---

Fix `isolateSubtrees` stopping at the shadow root when the trap is in shadow DOM inside an iframe, which left the rest of the iframe active.
