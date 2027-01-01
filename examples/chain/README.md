# Example chain

- `chain.yaml`: Claude Code settings, `push: false`, and a `Tests` command.
- `01-delivery-fee.md`: `Route: code` (sonnet, medium, review and test on).
- `02-empty-cart.md`: `Route: ui` (sonnet, high, review and test on).
- `03-shipping-label.md`: `Route: light` (haiku, low, review and test off).

Copy this folder into your project as `chains/shop`, edit it, then check and run it from that project:

```sh
cp -r examples/chain <project>/chains/shop
handoff-chains check chains/shop
handoff-chains run chains/shop --allow-agent
```
