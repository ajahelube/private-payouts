import { test } from "node:test";
import assert from "node:assert/strict";
import {
  crc32, encodePayAddressBytes, decodePayAddressBytes, isValidPayAddressFormat,
  buildPaymentLink, parsePaymentLink, formatReceipt, truncateAddress,
  safetyScore, safetyVerdict, SAFETY_CHECKS, bytesToBase64Url,
  isPlausiblePayAddress, qrOptionsFor,
  MODE_IDS, DEFAULT_MODE, getModePreset, isValidMode,
} from "../src/logic.js";

const fill = (n, v) => new Uint8Array(n).fill(v);
const sampleAddress = () => encodePayAddressBytes({
  authority: fill(33, 2), discovery: fill(33, 3), encryption: fill(33, 4),
  nullifierCommitment: fill(32, 5),
});

test("crc32 matches known vector", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("pay address round-trips at 135 bytes", () => {
  const addr = sampleAddress();
  assert.ok(addr);
  const decoded = decodePayAddressBytes(addr);
  assert.equal(decoded.authority[0], 2);
  assert.equal(decoded.nullifierCommitment.length, 32);
  assert.ok(isValidPayAddressFormat(addr));
});

test("tampered or malformed addresses are rejected", () => {
  const addr = sampleAddress();
  const tampered = addr.slice(0, 20) + (addr[20] === "A" ? "B" : "A") + addr.slice(21);
  assert.equal(isValidPayAddressFormat(tampered), false);
  assert.equal(isValidPayAddressFormat("not an address"), false);
  assert.equal(isValidPayAddressFormat(""), false);
  assert.equal(encodePayAddressBytes({ authority: fill(32, 1), discovery: fill(33, 1), encryption: fill(33, 1), nullifierCommitment: fill(32, 1) }), null);
});

test("payment link encode/decode", () => {
  const addr = sampleAddress();
  const link = buildPaymentLink("https://example.com/app/", { address: addr, amount: 250, token: "usdc", label: "Brand deal" });
  const parsed = parsePaymentLink(new URL(link).search);
  assert.equal(parsed.address, addr);
  assert.equal(parsed.amount, 250);
  assert.equal(parsed.token, "USDC");
  assert.equal(parsed.label, "Brand deal");
  assert.equal(parsed.validFormat, true);
  assert.equal(buildPaymentLink("https://example.com/", { address: "junk" }), null);
  assert.equal(parsePaymentLink(""), null);
});

test("receipt discloses only the payment", () => {
  const addr = sampleAddress();
  const text = formatReceipt({ amount: 500, token: "USDC", brand: "Acme", address: addr, date: new Date("2027-01-10T00:00:00Z") });
  assert.match(text, /500 USDC/);
  assert.match(text, /Acme/);
  assert.ok(text.includes(truncateAddress(addr)));
  assert.ok(!text.includes(addr), "full address must not be in receipt");
});

test("safety checklist scoring and threshold", () => {
  assert.equal(safetyScore([]), 0);
  assert.equal(safetyScore(SAFETY_CHECKS.map((c) => c.id)), 100);
  assert.equal(safetyScore(["address", "memo", "quote"]), 70);
  assert.match(safetyVerdict(70), /Do not send yet/);
  assert.match(safetyVerdict(85), /Safe to send/);
});

test("184-char SDK address builds a payment link and QR payload", () => {
  // Real SDK addresses observed live are 184 Base64URL chars (138 bytes),
  // longer than the 135-byte fallback format. Regression: buildPaymentLink
  // used to reject them and the UI failed silently.
  const sdkAddress = bytesToBase64Url(fill(138, 7));
  assert.equal(sdkAddress.length, 184);
  assert.equal(isValidPayAddressFormat(sdkAddress), false);
  assert.ok(isPlausiblePayAddress(sdkAddress));
  const link = buildPaymentLink("https://ajahelube.github.io/private-payouts/", {
    address: sdkAddress, amount: 250, token: "USDC", label: "January brand deal",
  });
  assert.ok(link, "link must be built for a real SDK address");
  const parsed = parsePaymentLink(new URL(link).search);
  assert.equal(parsed.address, sdkAddress);
  assert.equal(parsed.amount, 250);
  assert.equal(parsed.label, "January brand deal");
  assert.equal(parsed.validFormat, true);
  const qr = qrOptionsFor(link);
  assert.equal(qr.errorCorrectionLevel, "M");
  assert.ok(qr.fitsQr);
  assert.ok(qr.payloadLength > 250 && qr.payloadLength < 400);
  assert.equal(qrOptionsFor("x".repeat(3000)).fitsQr, false);
  assert.equal(isPlausiblePayAddress("junk"), false);
});

test("mode presets cover market, creator and ajo with plain defaults", () => {
  assert.deepEqual(MODE_IDS, ["market", "creator", "ajo"]);
  for (const id of MODE_IDS) {
    const m = getModePreset(id);
    assert.equal(m.id, id);
    assert.ok(m.amount > 0);
    assert.equal(m.token, "USDC");
    assert.ok(m.label.length > 0);
    assert.ok(m.helper.length > 0, "pidgin helper line present");
    assert.ok(m.examples.length >= 2);
    assert.ok(m.hidden.length >= 3 && m.notHidden.length >= 3);
    for (const ex of m.examples) assert.ok(ex.amount > 0 && ex.label.length > 0);
  }
  assert.equal(DEFAULT_MODE, "market");
  assert.equal(getModePreset("nonsense").id, "market", "unknown mode falls back safely");
  assert.equal(isValidMode("ajo"), true);
  assert.equal(isValidMode(""), false);
  assert.equal(isValidMode(null), false);
});

test("market preset has customer payment and supplier examples with naira context", () => {
  const m = getModePreset("market");
  const titles = m.examples.map((e) => e.title);
  assert.ok(titles.includes("Customer payment"));
  assert.ok(titles.includes("Pay supplier"));
  assert.match(m.story, /Mama Nkechi/);
  assert.match(m.linkHelper, /naira/i);
  assert.ok(m.examples.every((e) => /USDC/.test(e.note)));
});

test("ajo and creator presets match the promised examples", () => {
  const ajo = getModePreset("ajo");
  assert.equal(ajo.amount, 20);
  assert.match(ajo.label, /ajo contribution/i);
  assert.equal(ajo.examples[0].amount, 20);
  const creator = getModePreset("creator");
  assert.equal(creator.amount, 250);
  assert.equal(creator.label, "January brand deal");
});

test("payment link carries the mode and old links still parse", () => {
  const addr = sampleAddress();
  const link = buildPaymentLink("https://example.com/app/", {
    address: addr, amount: 20, token: "USDC", label: "Weekly ajo contribution", mode: "ajo",
  });
  const parsed = parsePaymentLink(new URL(link).search);
  assert.equal(parsed.mode, "ajo");
  assert.equal(parsed.amount, 20);
  const old = parsePaymentLink(new URL(buildPaymentLink("https://example.com/app/", { address: addr, amount: 5 })).search);
  assert.equal(old.mode, null);
  const bad = parsePaymentLink(`?pay=${addr}&mode=hacked`);
  assert.equal(bad.mode, null);
});

test("receipt party label follows the mode", () => {
  const text = formatReceipt({
    amount: 20, token: "USDC", brand: "Adaeze", partyLabel: getModePreset("ajo").receiptPartyLabel,
    date: new Date("2027-01-10T00:00:00Z"),
  });
  assert.match(text, /Member: Adaeze/);
  assert.match(text, /20 USDC/);
});
