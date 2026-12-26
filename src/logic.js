// Pure logic for Private Payouts. No network, no DOM — unit tested.
//
// Pay address format (Anoma Pay SDK README, @anomaorg/anoma-app-sdk 2.0.1):
// authority pubkey 33B + discovery pubkey 33B + encryption pubkey 33B +
// nullifier key commitment 32B + CRC32 checksum 4B = 135 bytes, Base64URL.

export const PAY_ADDRESS_BYTE_LENGTH = 135;

// --- CRC32 (IEEE, same polynomial the SDK's crc-32 dependency uses) ---
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// --- Base64URL ---
export function bytesToBase64Url(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlToBytes(str) {
  if (typeof str !== "string" || !/^[A-Za-z0-9_-]+$/.test(str)) return null;
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  try {
    const bin = atob(padded);
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

// --- Pay address encode / validate (format level) ---
export function encodePayAddressBytes({ authority, discovery, encryption, nullifierCommitment }) {
  const parts = [authority, discovery, encryption, nullifierCommitment];
  const sizes = [33, 33, 33, 32];
  for (let i = 0; i < 4; i++) {
    if (!(parts[i] instanceof Uint8Array) || parts[i].length !== sizes[i]) return null;
  }
  const body = new Uint8Array(131);
  let off = 0;
  for (const p of parts) { body.set(p, off); off += p.length; }
  const full = new Uint8Array(PAY_ADDRESS_BYTE_LENGTH);
  full.set(body, 0);
  const checksum = crc32(body);
  // SDK stores the CRC32 little-endian (crc-32 package buf() convention is
  // verified at runtime against isValidPayAddress when the SDK loads).
  full[131] = checksum & 0xff;
  full[132] = (checksum >>> 8) & 0xff;
  full[133] = (checksum >>> 16) & 0xff;
  full[134] = (checksum >>> 24) & 0xff;
  return bytesToBase64Url(full);
}

export function decodePayAddressBytes(address) {
  const bytes = base64UrlToBytes(typeof address === "string" ? address.trim() : "");
  if (!bytes || bytes.length !== PAY_ADDRESS_BYTE_LENGTH) return null;
  const body = bytes.slice(0, 131);
  const stored = (bytes[131] | (bytes[132] << 8) | (bytes[133] << 16) | (bytes[134] << 24)) >>> 0;
  if (crc32(body) !== stored) return null;
  return {
    authority: bytes.slice(0, 33),
    discovery: bytes.slice(33, 66),
    encryption: bytes.slice(66, 99),
    nullifierCommitment: bytes.slice(99, 131),
  };
}

// Format-level validation wrapper. When the real SDK is loaded the app also
// runs isValidPayAddress() from @anomaorg/anoma-app-sdk and requires both.
export function isValidPayAddressFormat(address) {
  return decodePayAddressBytes(address) !== null;
}

// Real SDK addresses observed live (2026-12-25) are 184 Base64URL chars =
// 138 bytes, 3 bytes longer than the 135-byte format above. The SDK is the
// authority on those; locally we accept the shape so payment links, QR
// codes and brand view never reject a genuine SDK address. The 135-byte
// fallback format still gets full CRC32 verification.
export const SDK_PAY_ADDRESS_BYTE_LENGTH = 138;

export function isPlausiblePayAddress(address) {
  if (isValidPayAddressFormat(address)) return true;
  const bytes = base64UrlToBytes(typeof address === "string" ? address.trim() : "");
  return bytes !== null && bytes.length === SDK_PAY_ADDRESS_BYTE_LENGTH;
}

export function truncateAddress(address, head = 10, tail = 6) {
  if (typeof address !== "string" || address.length <= head + tail + 1) return address || "";
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

// --- Mode presets: market seller / creator / ajo group ---
// One private payment flow, three everyday Nigerian uses. Presets only
// change words, examples and defaults. The SDK flow underneath is identical.
export const MODE_IDS = ["market", "creator", "ajo"];

export function isValidMode(id) {
  return MODE_IDS.includes(id);
}

export const MODE_PRESETS = {
  market: {
    id: "market",
    tabLabel: "Market seller",
    tabSub: "Shop, stall or online seller",
    headline: "Sell well. Keep your business private.",
    story: "Mama Nkechi sells fabric. When a customer pays her normal wallet, they can follow it and guess her sales, her suppliers and her profit. When she pays a supplier, other suppliers can see what she paid. A private pay address lets her collect and pay without showing her whole business.",
    helper: "Customer go pay you. Dem no go see your whole business.",
    createHeading: "1 \u00b7 Your private pay address",
    shareLabel: "Your pay address. Share this with customers, or use it when you pay a supplier.",
    linkHeading: "2 \u00b7 Payment link + QR",
    linkHelper: "Make one link for one payment. Agree the naira value first, then collect the USDC amount you both agreed. This page does not set any exchange rate.",
    amount: 45,
    token: "USDC",
    label: "Customer payment for fabric order",
    labelPlaceholder: "What is this payment for?",
    examples: [
      { title: "Customer payment", amount: 45, label: "Customer payment for fabric order", note: "45 USDC from a customer. Agree the naira value before you send the link." },
      { title: "Pay supplier", amount: 180, label: "Pay supplier for new fabric stock", note: "180 USDC to your supplier. Your other suppliers do not need to see this price." },
    ],
    payerHeading: "3 \u00b7 Check before you pay",
    payerHelper: "Customer or supplier, paste the pay address here first. We check the address is correct before any money moves.",
    payerName: "customer",
    recipientName: "seller",
    receiptHeading: "4 \u00b7 Proof of one payment",
    receiptHelper: "Need proof for a loan or a dispute? Show this one payment only. Your other sales and suppliers stay private.",
    receiptPartyLabel: "Customer or supplier",
    receiptPartyPlaceholder: "Name of customer or supplier",
    receiptNotePlaceholder: "Fabric order, this week",
    hiddenTitle: "Hidden from customers and suppliers",
    hidden: [
      "Your main wallet and balance",
      "What you pay each supplier, and your profit margin",
      "Your other customers and daily sales",
      "How and where you cash out to naira",
    ],
    notHidden: [
      "The amount this one person agreed with you",
      "Anything you choose to put on a receipt",
      "Records you must keep for tax or a loan",
      "What you post publicly about your shop",
    ],
    safetyHelper: "Collecting privately is half the work. Cashing out to naira is where money can leak. Run this check before every send.",
  },
  creator: {
    id: "creator",
    tabLabel: "Creator",
    tabSub: "Brand deals and paid posts",
    headline: "Get paid for brand deals in private.",
    story: "A brand pays your normal wallet and can then see every other deal, your rates and your balance. A private pay address lets each brand pay you without a window into the rest of your work.",
    helper: "Brand go pay you. Dem no need see every other deal.",
    createHeading: "1 \u00b7 Your private pay address",
    shareLabel: "Your pay address. Share this with the brand, not your main wallet.",
    linkHeading: "2 \u00b7 Payment link + QR for the brand",
    linkHelper: "Make one link for one deal. The brand sees the amount for this deal only.",
    amount: 250,
    token: "USDC",
    label: "January brand deal",
    labelPlaceholder: "What is this payment for?",
    examples: [
      { title: "Brand deal", amount: 250, label: "January brand deal", note: "250 USDC for a January brand deal." },
      { title: "Paid post", amount: 80, label: "Paid post this week", note: "80 USDC for one paid post." },
    ],
    payerHeading: "3 \u00b7 Brand view: check before you pay",
    payerHelper: "Brand team, paste the creator pay address here first. We check the address is correct before any money moves.",
    payerName: "brand",
    recipientName: "creator",
    receiptHeading: "4 \u00b7 Proof of one payment",
    receiptHelper: "Prove this one deal for your records or tax. Your other deals and rates stay private.",
    receiptPartyLabel: "Brand",
    receiptPartyPlaceholder: "Brand name",
    receiptNotePlaceholder: "January campaign",
    hiddenTitle: "Hidden from the brand",
    hidden: [
      "Your main wallet and balance",
      "Your other brand deals and rates",
      "Your cash out history and bank trail",
      "Who else has paid you",
    ],
    notHidden: [
      "The amount this brand agreed to pay you",
      "Anything you choose to put on a receipt",
      "Records you must keep for tax or contracts",
      "What you post publicly about the deal",
    ],
    safetyHelper: "Getting paid privately is half the work. Cashing out to naira is where money can leak. Run this check before every send.",
  },
  ajo: {
    id: "ajo",
    tabLabel: "Ajo group",
    tabSub: "Ajo and esusu savings",
    headline: "Ajo contributions, private and clear.",
    story: "In many ajo and esusu groups, every contribution is public, so everyone can guess who is struggling and who just collected a big payout. A private contribution link keeps each member payment private, while the receipt still proves who paid.",
    helper: "Ajo money na trust money. Make contribution private, make record clear.",
    createHeading: "1 \u00b7 Your group private pay address",
    shareLabel: "Group pay address. Share this with members for contributions.",
    linkHeading: "2 \u00b7 Ajo contribution link + QR",
    linkHelper: "Make one link for this round. Every member pays the same agreed amount, in private. Agree the naira value first if your group thinks in naira.",
    amount: 20,
    token: "USDC",
    label: "Weekly ajo contribution",
    labelPlaceholder: "Which round is this?",
    examples: [
      { title: "Weekly contribution", amount: 20, label: "Weekly ajo contribution", note: "20 USDC weekly ajo contribution from each member." },
      { title: "Monthly contribution", amount: 50, label: "Monthly ajo contribution", note: "50 USDC monthly ajo contribution from each member." },
    ],
    payerHeading: "3 \u00b7 Member view: check before you pay",
    payerHelper: "Member, paste the group pay address here first. We check the address is correct before any money moves.",
    payerName: "member",
    recipientName: "group",
    receiptHeading: "4 \u00b7 Proof of one contribution",
    receiptHelper: "Each member can prove their own contribution for the group record, without showing their other money.",
    receiptPartyLabel: "Member",
    receiptPartyPlaceholder: "Member name",
    receiptNotePlaceholder: "Week 4 contribution",
    hiddenTitle: "Hidden from other members",
    hidden: [
      "Each member main wallet and balance",
      "Who has paid early or late, unless they share a receipt",
      "What a member does with their payout",
      "How a member cashes out to naira",
    ],
    notHidden: [
      "The contribution amount the group agreed",
      "Any receipt a member chooses to share with the group",
      "The group record the organiser must keep",
      "Anything the group agrees to make public",
    ],
    safetyHelper: "Collecting contributions privately is half the work. Cashing out a payout to naira is where money can leak. Run this check before every send.",
  },
};

export const DEFAULT_MODE = "market";

export function getModePreset(id) {
  return MODE_PRESETS[isValidMode(id) ? id : DEFAULT_MODE];
}

// --- Payment link encode / decode ---
export function buildPaymentLink(baseUrl, { address, amount, token = "USDC", label = "", mode = "" }) {
  if (!isPlausiblePayAddress(address)) return null;
  const url = new URL(baseUrl);
  url.searchParams.set("pay", address);
  const amt = Number(amount);
  if (Number.isFinite(amt) && amt > 0) url.searchParams.set("amount", String(amt));
  if (token) url.searchParams.set("token", String(token).toUpperCase().slice(0, 10));
  if (label) url.searchParams.set("label", String(label).slice(0, 80));
  if (isValidMode(mode)) url.searchParams.set("mode", mode);
  return url.toString();
}

export function parsePaymentLink(search) {
  const params = new URLSearchParams(search || "");
  const address = params.get("pay") || "";
  if (!address) return null;
  const amount = Number(params.get("amount"));
  return {
    address,
    validFormat: isPlausiblePayAddress(address),
    amount: Number.isFinite(amount) && amount > 0 ? amount : null,
    token: (params.get("token") || "USDC").toUpperCase().slice(0, 10),
    label: (params.get("label") || "").slice(0, 80),
    mode: isValidMode(params.get("mode")) ? params.get("mode") : null,
  };
}

// --- QR payload ---
// A payment link with a 184-char SDK address runs ~280 chars. That fits a
// QR code comfortably at error correction level M with auto version
// (byte mode capacity is over 1,000 chars at M), but the default level
// and small render size made dense codes unreliable, so pin M + 512px.
export function qrOptionsFor(payload) {
  return {
    errorCorrectionLevel: "M",
    width: 512,
    margin: 2,
    payloadLength: typeof payload === "string" ? payload.length : 0,
    // Conservative byte-mode ceiling for level M at max version is 2,331;
    // flag anything approaching it so the UI can fall back to link only.
    fitsQr: typeof payload === "string" && payload.length > 0 && payload.length <= 2000,
  };
}

// --- Selective disclosure receipt ---
export function formatReceipt({ amount, token = "USDC", brand = "", address = "", date = new Date(), note = "", partyLabel = "From" }) {
  const amt = Number(amount);
  const lines = [
    "PRIVATE PAYOUTS RECEIPT",
    `Date: ${date.toISOString().slice(0, 10)}`,
  ];
  if (brand) lines.push(`${partyLabel}: ${brand}`);
  if (Number.isFinite(amt) && amt > 0) lines.push(`Amount: ${amt.toLocaleString("en-US")} ${token}`);
  if (address) lines.push(`Pay address: ${truncateAddress(address)}`);
  if (note) lines.push(`Note: ${note}`);
  lines.push("Wallet history not disclosed. This receipt shows only this payment.");
  return lines.join("\n");
}

// --- Naira cash-out safety checklist (adapted from NairaRoute Guard) ---
export const SAFETY_CHECKS = [
  { id: "address", label: "I compared the first and last 6 characters of the destination address", weight: 25 },
  { id: "memo", label: "Recipient confirmed whether a memo is required, and I copied it exactly", weight: 25 },
  { id: "quote", label: "The rate quote has not expired and the fee is shown before I send", weight: 20 },
  { id: "name", label: "Bank account name matches the person or business I expect", weight: 15 },
  { id: "test", label: "For a new recipient, I will send a small test amount first", weight: 15 },
];

export const SAFETY_THRESHOLD = 80;

export function safetyScore(checkedIds) {
  const total = SAFETY_CHECKS.reduce((s, c) => s + c.weight, 0);
  const got = SAFETY_CHECKS.filter((c) => checkedIds.includes(c.id)).reduce((s, c) => s + c.weight, 0);
  return Math.round((got / total) * 100);
}

export function safetyVerdict(score) {
  return score >= SAFETY_THRESHOLD
    ? "Safe to send. Screenshot this check with your receipt."
    : "Do not send yet. Finish the heavy checks first.";
}
