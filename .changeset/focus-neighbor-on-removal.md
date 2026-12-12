---
'focus-trap': patch
---

Move focus to the tab-order neighbor (instead of the first tabbable node) when the focused node is removed from the DOM, and skip nodes that are no longer connected or became disabled.
