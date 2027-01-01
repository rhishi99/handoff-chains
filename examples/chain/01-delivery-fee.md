Commit: fix(cart): total includes the delivery fee
Allowed: ^(src/cart|test/cart)
Route: code
Tests: test/cart/total.test.js

The cart total in `src/cart/total.js` leaves out the delivery fee when the subtotal is below the free-shipping limit. Add the fee to the total and add tests for orders below and at the limit.
