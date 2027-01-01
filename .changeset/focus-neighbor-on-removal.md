---
'focus-trap': patch
---

When the focused node is removed from the DOM, move focus to the previous tabbable node (instead of the first one) so that the next Tab goes to the node that followed the removed one.
