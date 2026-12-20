# Marketplace binary policy mirror

Source: [Worker stage-1 63490aabd4ef3aa06e09d8f24934e980ac67eb96](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/63490aabd4ef3aa06e09d8f24934e980ac67eb96/src/offline-game-marketplace).

The twelve portable TypeScript validation modules in this directory are copied byte-for-byte from that revision. The prefix inspector extracts the Worker runtime's dimension/signature functions and imports the same texture budget; its failure helper uses a browser-compatible Error. The adjacent local package adapter supplies the exact hashed bytes, package-scoped ledger and final dependency check. The existing browser decoder remains a separate requirement. Storage deadlines and provider read-count charges remain exclusively in the Worker. Do not import these modules into ordinary editing paths.

For changes to the Worker wire/validation contract, update this mirror in the same coordinated checkpoint, compare file contents against the pinned source and update this provenance. Native tests/builds and representative fixtures must verify actual acceptance parity before release. Do not enable either gate from this source checkpoint.

Run `npm run verify:binary-policy` to compare the working-tree validator bytes against `policy-lock.json`. With a local Worker checkout, run `npm run verify:binary-policy -- --worker /path/to/worker stage-1` to compare its committed source blobs (including the extracted prefix source). No network, automatic source updates, or new mandatory CI gate. Update the lock and provenance together only after reviewing changes in both repositories. A passing source lock does not prove functional parity.

The first-head WASM capability agreement is enforced in the package adapters: standalone WASM assets require the WASM CSP variant, while registered engines may request it without standalone assets. The portable validator sources and extracted prefix functions are otherwise unchanged.
