# Private Payouts

**Get paid for brand deals without your whole wallet being public.**

Nigerian creators share a private AnomaPay pay address, payment link and QR with brands instead of their main wallet. The brand can pay and validate the address. They cannot browse the creator's other deals, balances or cash-out history. A selective disclosure receipt proves one payment for records without exposing wallet history, and a weighted naira cash-out safety checklist guards the last mile.

Built for the BNB Chain Privacy Hackathon, AnomaPay track.

## Run it

Static site, no build step. Serve the folder with any static server:

```bash
npx serve .
# or
python3 -m http.server 8000
```

Then open the page. Tests:

```bash
npm test
```

## AnomaPay integration

- SDK: `@anomaorg/anoma-app-sdk` **2.0.1** (verified on npm, published 2026-11-25), loaded in the browser as an ES module from jsDelivr (`+esm`). esm.sh does not work for this package: `@anomaorg/arm-bindings` locates its `.wasm` relative to `import.meta.url`, and esm.sh's `/es2022/` path makes that resolve outside the package (404). jsDelivr rewrites the base URL to the real package file, so the wasm loads. The SDK README documents the same class of failure under Vite dev pre-bundling.
- On "Create my private pay address" the app calls `initSdk()` (initialises the `@anomaorg/arm-bindings` WASM), then `createUserKeyring()`, `getPayAddressFromKeyring(keyring)` and `isValidPayAddress(address)` from the SDK.
- Pay address format per SDK docs: authority + discovery + encryption public keys (33 bytes each) + nullifier key commitment (32 bytes) + CRC32 checksum (4 bytes) = 135 bytes, Base64URL encoded.
- Brand view validates pasted addresses at format/checksum level locally and, once the SDK is loaded, with the SDK's `isValidPayAddress`.
- Keys are generated in the browser, never transmitted, and not stored by the page.

## Honest scope

- **Real:** SDK keyring generation and pay address encoding/validation in browser (when the SDK and its large WASM bindings load), payment link and QR generation (QR rendered locally, address never sent to a QR service), selective disclosure receipt, cash-out safety checklist.
- **Labelled fallback:** if the SDK cannot load, the app generates a format-compatible demo address from WebCrypto keys and labels it clearly. It is not an Anoma keyring. Do not receive real funds on a fallback address.
- **Not implemented, never faked:** shielded mint/transfer settlement. That execution path runs through the AnomaPay backend and indexer (the SDK builds backend `Parameters` payloads via `TransferBuilder` and needs backend network configuration, verifying keys and indexer access). This app packages and validates the payment request. It does not move funds.
- Key backup/persistence is intentionally not stored in this demo. Production needs encrypted local storage or passkey derived keyrings (the SDK supports `createUserKeyringFromPasskey`).

## Roadmap

1. Backend/indexer credentials from Heliax to execute shielded transfers end to end.
2. Passkey derived keyring with encrypted backup.
3. Balance and incoming payment detection via the indexer.
4. One tap cash-out handoff into NairaRoute Guard route ranking.

## Licence

MIT
