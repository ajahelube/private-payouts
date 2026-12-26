# Private Payouts

**Private payments for everyday Nigerian traders and creators.**

Built with the AnomaPay SDK for the BNB Chain Privacy Hackathon, AnomaPay track.

Mama Nkechi sells fabric. When a customer pays her normal wallet, they can follow it and guess her sales, her suppliers and her profit margin. When she pays a supplier, other suppliers can see what she paid. When her ajo group collects contributions in public, everyone can guess who is struggling and who just collected a big payout. And when she needs proof of one payment for a loan or a dispute, a public wallet forces her to show everything.

Private Payouts gives her one simple flow instead. She creates a private AnomaPay pay address in her browser, shares a payment link or QR for one payment at a time, checks addresses before paying, shows a receipt for a single payment when she needs proof, and runs a naira cash out safety check before she sends money to her bank. Customers, suppliers and fellow ajo members see the payment they agreed with her. They do not get a window into her whole business.

## Three modes, one flow

Pick who you are at the top. The words, examples and default amounts change. The private payment underneath stays the same.

- **Market seller** (the default): customer payment and pay supplier examples in USDC, with naira context. Agree the naira value first, then collect the USDC amount you both agreed. This page does not set any exchange rate.
- **Creator**: brand deals, for example 250 USDC for a January brand deal. Each brand pays without seeing your other deals or rates.
- **Ajo group**: ajo and esusu contributions, for example a 20 USDC weekly ajo contribution link for every member. Contributions stay private, and each member can still prove their own payment with a receipt.

Payment links carry the mode, so a customer, brand or ajo member who opens a link sees the right words for that payment. Old links without a mode still work.

The copy is plain English with light Nigerian pidgin helper lines, big tap targets, and a mobile first layout, because the hero user is a trader on a phone, not a developer at a desk.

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

## How the AnomaPay SDK is used

- SDK: `@anomaorg/anoma-app-sdk` **2.0.1** (verified on npm, published 2026-11-25), loaded in the browser as an ES module from jsDelivr (`+esm`). esm.sh does not work for this package: `@anomaorg/arm-bindings` locates its `.wasm` relative to `import.meta.url`, and esm.sh's `/es2022/` path makes that resolve outside the package (404). jsDelivr rewrites the base URL to the real package file, so the wasm loads. The SDK README documents the same class of failure under Vite dev pre-bundling.
- `initSdk()` starts the SDK and its WASM bindings in the browser.
- `createUserKeyring()` creates the user's private keys locally, in the page session only.
- `getPayAddressFromKeyring(keyring)` turns that keyring into the shareable pay address. Verified live: a real SDK keyring produces a 184 character pay address in the browser.
- `isValidPayAddress(address)` checks a pay address before anyone pays it. The payer view uses it whenever the SDK is loaded, and falls back to a local format and checksum check, labelled as such, when it is not.
- Pay address format per SDK docs: authority + discovery + encryption public keys (33 bytes each) + nullifier key commitment (32 bytes) + CRC32 checksum (4 bytes), Base64URL encoded. Real SDK addresses observed live are 184 Base64URL characters, so link and QR generation accept the SDK shape and never reject a genuine SDK address.
- Keys are generated in the browser, never transmitted, and not stored by the page.

## Honest scope

- **Real:** SDK keyring generation and pay address creation and validation in the browser (when the SDK and its large WASM bindings load), payment link and QR generation (QR rendered locally, the address is never sent to a QR service), proof of one payment receipt, and the weighted naira cash out safety checklist. Below a score of 80, the app says do not send yet.
- **Labelled fallback:** if the SDK cannot load, the app says so and generates a format compatible demo address from WebCrypto keys, labelled clearly in the UI. It is not an Anoma keyring. Do not receive real funds on a fallback address.
- **Not implemented, never faked:** shielded mint and transfer settlement. That execution path runs through the AnomaPay backend and indexer (the SDK builds backend `Parameters` payloads via `TransferBuilder` and needs backend network configuration, verifying keys and indexer access). This app packages and validates the payment request. It does not move funds, and no transaction is faked.
- **Keys:** session only. Key backup and persistence are intentionally not stored in this demo. Production needs encrypted local storage or passkey derived keyrings (the SDK supports `createUserKeyringFromPasskey`).
- **Rates:** amounts are in USDC. The app never quotes a naira rate. Traders and ajo groups agree the naira value with the other party first.

## Why this use case

Anoma asked for creative real world uses of AnomaPay that make onchain privacy easier. Ajo contributions, market supplier privacy and naira cash out safety in one simple flow is a use case built for how money already moves in Nigeria: trust based savings groups, traders who guard their margins, and a risky last mile into naira. Privacy here is not hiding from the law. It is a trader choosing who sees her business, and proving one payment when she needs to.

## Roadmap

1. Backend and indexer credentials from Heliax to execute shielded transfers end to end.
2. Passkey derived keyring with encrypted backup, so Mama Nkechi does not lose her keys when she changes phones.
3. Balance and incoming payment detection via the indexer, with a simple ajo round view for organisers.
4. One tap cash out handoff into NairaRoute Guard route ranking.

## Licence

MIT
