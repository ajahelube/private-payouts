import { test } from "node:test";
import assert from "node:assert/strict";
import {
  crc32, encodePayAddressBytes, decodePayAddressBytes, isValidPayAddressFormat,
  buildPaymentLink, parsePaymentLink, formatReceipt, truncateAddress,
  safetyScore, safetyVerdict, SAFETY_CHECKS,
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
