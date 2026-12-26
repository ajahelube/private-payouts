import {
  encodePayAddressBytes, isPlausiblePayAddress, buildPaymentLink,
  parsePaymentLink, formatReceipt, SAFETY_CHECKS, safetyScore, safetyVerdict,
  qrOptionsFor, getModePreset, DEFAULT_MODE,
} from "./logic.js";

const $ = (id) => document.getElementById(id);
// jsDelivr +esm, not esm.sh: arm-bindings locates its .wasm relative to
// import.meta.url (../../generated/web/wasm-bindgen/index_bg.wasm). esm.sh
// serves the JS from /es2022/, so that path resolves outside the package
// and 404s. jsDelivr rewrites the base URL to the real package file, so
// the wasm resolves inside the package and loads (verified 2026-12-25).
const SDK_URL = "https://cdn.jsdelivr.net/npm/@anomaorg/anoma-app-sdk@2.0.1/+esm";
const SDK_TIMEOUT_MS = 90000;
let sdk = null;
let currentAddress = "";
let addressIsRealSdk = false;
let currentMode = DEFAULT_MODE;
const preset = () => getModePreset(currentMode);

// Mode switch: words, examples and defaults change. The SDK flow does not.
function applyMode(id) {
  const m = getModePreset(id);
  currentMode = m.id;
  for (const btn of document.querySelectorAll(".modeBtn")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.mode === m.id));
  }
  $("modeHeadline").textContent = m.headline;
  $("modeStory").textContent = m.story;
  $("modeHelper").textContent = m.helper;
  $("createHeading").textContent = m.createHeading;
  $("shareLabel").textContent = m.shareLabel;
  $("linkHeading").textContent = m.linkHeading;
  $("linkHelper").textContent = m.linkHelper;
  $("amount").value = m.amount;
  $("token").value = m.token;
  $("label").value = m.label;
  $("label").placeholder = m.labelPlaceholder;
  $("payerHeading").textContent = m.payerHeading;
  $("payerHelper").textContent = m.payerHelper;
  $("receiptHeading").textContent = m.receiptHeading;
  $("receiptHelper").textContent = m.receiptHelper;
  $("receiptPartyLabel").textContent = m.receiptPartyLabel;
  $("receiptBrand").placeholder = m.receiptPartyPlaceholder;
  $("receiptNote").placeholder = m.receiptNotePlaceholder;
  $("hiddenTitle").textContent = m.hiddenTitle;
  $("safetyHelper").textContent = m.safetyHelper;
  const fillList = (el, items) => {
    el.replaceChildren(...items.map((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    }));
  };
  fillList($("hiddenList"), m.hidden);
  fillList($("notHiddenList"), m.notHidden);
  fillList($("payerSteps"), [
    "Open your AnomaPay compatible wallet or app.",
    `Choose send to pay address and paste the ${m.recipientName} address exactly. Compare the first and last 6 characters.`,
    "Enter the amount from the link. Confirm the token and network before sending.",
    `Send the ${m.recipientName} the transaction reference. They can share a receipt that shows only this payment.`,
  ]);
  const examplesEl = $("examples");
  examplesEl.replaceChildren(...m.examples.map((ex) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "exampleBtn";
    const title = document.createElement("strong");
    title.textContent = `${ex.title} · ${ex.amount} ${m.token}`;
    const note = document.createElement("span");
    note.textContent = ex.note;
    btn.append(title, note);
    btn.addEventListener("click", () => {
      $("amount").value = ex.amount;
      $("token").value = m.token;
      $("label").value = ex.label;
    });
    return btn;
  }));
}
for (const btn of document.querySelectorAll(".modeBtn")) {
  btn.addEventListener("click", () => applyMode(btn.dataset.mode));
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms)),
  ]);
}

async function loadSdk() {
  if (sdk) return sdk;
  $("sdkStatus").textContent = "Loading AnomaPay SDK…";
  const mod = await withTimeout(import(/* @vite-ignore */ SDK_URL), SDK_TIMEOUT_MS, "SDK download");
  $("sdkStatus").textContent = "SDK downloaded. Initialising WASM bindings (large file, first load can take a while)…";
  if (typeof mod.initSdk === "function") {
    await withTimeout(mod.initSdk(), SDK_TIMEOUT_MS, "WASM initialisation");
  }
  sdk = mod;
  return sdk;
}

// Fallback: format-compatible address from WebCrypto keys. NOT an Anoma
// keyring — labelled as such in the UI, never for real funds.
async function fallbackAddress() {
  const pub = async () => {
    const pair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const compressed = new Uint8Array(33);
    compressed[0] = raw[64] % 2 === 0 ? 0x02 : 0x03;
    compressed.set(raw.slice(1, 33), 1);
    return compressed;
  };
  const commitment = new Uint8Array(
    await crypto.subtle.digest("SHA-256", crypto.getRandomValues(new Uint8Array(32))));
  return encodePayAddressBytes({
    authority: await pub(), discovery: await pub(), encryption: await pub(),
    nullifierCommitment: commitment,
  });
}

$("createBtn").addEventListener("click", async () => {
  $("createBtn").disabled = true;
  try {
    const mod = await loadSdk();
    const keyring = mod.createUserKeyring();
    currentAddress = mod.getPayAddressFromKeyring(keyring);
    addressIsRealSdk = mod.isValidPayAddress(currentAddress);
    $("sdkStatus").textContent = "Created with the real AnomaPay SDK (v2.0.1) in your browser.";
    $("addressSource").textContent = "AnomaPay SDK keyring";
    $("keyWarning").textContent =
      "Your keys exist only in this page session. This demo does not store them. Do not receive real funds until key backup and backend settlement are wired up.";
  } catch (err) {
    console.warn("SDK load failed, using labelled fallback:", err);
    currentAddress = await fallbackAddress();
    addressIsRealSdk = false;
    const detail = err && err.message ? err.message : String(err);
    $("sdkStatus").textContent =
      `The AnomaPay SDK could not load here, so this is a local format-compatible demo address. Error: ${detail}`;
    $("addressSource").textContent = "Local fallback, demo only";
    $("keyWarning").textContent =
      "Warning: fallback address. It matches the pay address format and checksum, but it is not an Anoma keyring. Do not receive real funds on it.";
  }
  $("payAddress").textContent = currentAddress;
  $("addressBox").hidden = false;
  $("linkBtn").disabled = false;
  $("createBtn").disabled = false;
});

async function copyText(text, btn) {
  await navigator.clipboard.writeText(text);
  const old = btn.textContent;
  btn.textContent = "Copied";
  setTimeout(() => { btn.textContent = old; }, 1500);
}
$("copyAddress").addEventListener("click", (e) => copyText(currentAddress, e.target));
$("copyLink").addEventListener("click", (e) => copyText($("paymentLink").textContent, e.target));
$("copyReceipt").addEventListener("click", (e) => copyText($("receiptOut").textContent, e.target));

$("linkBtn").addEventListener("click", async () => {
  // Never fail silently: always show the link box, with either the link
  // or a plain explanation of what went wrong.
  $("linkBox").hidden = false;
  let link = null;
  try {
    link = buildPaymentLink(location.href, {
      address: currentAddress,
      amount: $("amount").value,
      token: $("token").value,
      label: $("label").value,
      mode: currentMode,
    });
  } catch (err) {
    $("paymentLink").textContent = "";
    $("qrImg").hidden = true;
    $("qrStatus").textContent = `Could not build the payment link: ${err && err.message ? err.message : err}`;
    return;
  }
  if (!link) {
    $("paymentLink").textContent = "";
    $("qrImg").hidden = true;
    $("qrStatus").textContent = currentAddress
      ? "That pay address was not recognised, so no link was made. Create a fresh pay address above and try again."
      : "Create a pay address first, then make the payment link.";
    return;
  }
  // Link renders first and stays, whatever happens to the QR code.
  $("paymentLink").textContent = link;
  const qr = qrOptionsFor(link);
  if (!qr.fitsQr) {
    $("qrImg").hidden = true;
    $("qrStatus").textContent = "This link is too long for a reliable QR code. Share the link above instead.";
    return;
  }
  $("qrStatus").textContent = "Generating QR code locally…";
  try {
    const QRCode = (await import("https://esm.sh/qrcode@1.5.4")).default;
    $("qrImg").src = await QRCode.toDataURL(link, {
      errorCorrectionLevel: qr.errorCorrectionLevel,
      width: qr.width,
      margin: qr.margin,
    });
    $("qrImg").hidden = false;
    $("qrStatus").textContent = "QR generated locally in your browser. The address was not sent to any QR service.";
  } catch (err) {
    console.warn("QR generation failed:", err);
    $("qrImg").hidden = true;
    $("qrStatus").textContent =
      `QR code could not be generated (${err && err.message ? err.message : err}). Share the link above instead.`;
  }
});

function validateForBrand(address) {
  const formatOk = isPlausiblePayAddress(address);
  let sdkNote = "";
  if (sdk && typeof sdk.isValidPayAddress === "function") {
    // SDK is the authority when loaded; local format check is the offline path.
    const sdkOk = sdk.isValidPayAddress(address);
    sdkNote = sdkOk
      ? " AnomaPay SDK validation passed."
      : " AnomaPay SDK validation FAILED. Do not pay this address.";
    return { ok: sdkOk, sdkNote };
  }
  return { ok: formatOk, sdkNote: " Address shape verified locally. Load the SDK above for full SDK validation." };
}

$("brandCheck").addEventListener("click", () => {
  const address = $("brandInput").value.trim();
  const { ok, sdkNote } = validateForBrand(address);
  $("brandResult").textContent = ok
    ? `Valid pay address.${sdkNote}`
    : `Invalid pay address. Check for missing characters and ask the ${preset().recipientName} to resend it.${sdkNote}`;
  $("brandResult").className = ok ? "status ok" : "status bad";
  $("brandInstructions").hidden = !ok;
});

// Prefill brand view when opened from a payment link.
const incoming = parsePaymentLink(location.search);
applyMode(incoming && incoming.mode ? incoming.mode : DEFAULT_MODE);
if (incoming) {
  $("brandInput").value = incoming.address;
  if (incoming.amount) $("amount").value = incoming.amount;
  if (incoming.token) $("token").value = incoming.token;
  if (incoming.label) $("label").value = incoming.label;
  $("brandCheck").click();
  document.getElementById("brand").scrollIntoView();
}

$("receiptBtn").addEventListener("click", () => {
  const text = formatReceipt({
    amount: $("amount").value,
    token: ($("token").value || "USDC").toUpperCase(),
    brand: $("receiptBrand").value,
    address: currentAddress,
    note: $("receiptNote").value,
    partyLabel: preset().receiptPartyLabel,
  });
  $("receiptOut").textContent = text;
  $("receiptOut").hidden = false;
  $("copyReceipt").hidden = false;
});

// Safety checklist
const checksEl = $("checks");
for (const check of SAFETY_CHECKS) {
  const label = document.createElement("label");
  label.className = "check";
  label.innerHTML = `<input type="checkbox" value="${check.id}"> <span>${check.label}</span> <em>${check.weight} pts</em>`;
  checksEl.appendChild(label);
}
checksEl.addEventListener("change", () => {
  const checked = [...checksEl.querySelectorAll("input:checked")].map((i) => i.value);
  const score = safetyScore(checked);
  $("scoreNum").textContent = score;
  $("scoreVerdict").textContent = safetyVerdict(score);
  $("scoreVerdict").className = score >= 80 ? "status ok" : "status bad";
});
