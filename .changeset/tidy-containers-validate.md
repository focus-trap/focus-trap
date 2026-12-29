---
'focus-trap': patch
---

Throw a clear error from `updateContainerElements()` (and `createFocusTrap()`) when a container selector matches no node, instead of crashing later with a null container; a failed update now keeps the trap's existing containers.
