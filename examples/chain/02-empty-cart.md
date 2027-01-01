Commit: feat(ui): show empty state on the cart page
Allowed: ^(src/ui/cart|test/ui/cart)
Route: ui
Tests: test/ui/cart.test.js

When the cart has no items, the cart page in `src/ui/cart.js` renders an empty list. Show a short message and a link back to the shop catalog, and add tests for the empty and non-empty states.
