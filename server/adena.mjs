// Checks an Adena "SignArbitrary" proof (ADR-036 style, nothing broadcast) with Node's own crypto, no extra packages.
// This matches verifyArbitrarySignature() in @adena-wallet/sdk: the public key must hash to the signer address,
// the signed document must be the canonical one for (chainId, signer, data), and the secp256k1 signature must be
// a valid low-S signature over sha256(sorted JSON of that document).
import crypto from "node:crypto";

const HALF_ORDER = BigInt("0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0");

// ---- bech32 (BIP-173), enough to turn 20 bytes into a g1... address ----
const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
function polymod(values) {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >> i) & 1) chk ^= G[i];
  }
  return chk;
}
const hrpExpand = (hrp) => [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31)];
function toWords(bytes) {
  const out = [];
  let acc = 0, bits = 0;
  for (const b of bytes) { acc = (acc << 8) | b; bits += 8; while (bits >= 5) { bits -= 5; out.push((acc >> bits) & 31); } }
  if (bits > 0) out.push((acc << (5 - bits)) & 31);
  return out;
}
export function bech32(hrp, bytes) {
  const data = toWords(bytes);
  const mod = polymod([...hrpExpand(hrp), ...data, 0, 0, 0, 0, 0, 0]) ^ 1;
  const check = [0, 1, 2, 3, 4, 5].map((i) => (mod >> (5 * (5 - i))) & 31);
  return hrp + "1" + [...data, ...check].map((d) => CHARSET[d]).join("");
}

// Address of a compressed secp256k1 public key: bech32("g", ripemd160(sha256(key)))
export function addressOf(pubKey33, prefix = "g") {
  const h = crypto.createHash("ripemd160").update(crypto.createHash("sha256").update(pubKey33).digest()).digest();
  return bech32(prefix, h);
}

// ---- the signed document ----
// Current Adena (SDK 0.2+): the text itself plus the page origin and a purpose, which bind the proof to one site and use.
export const SIGN_PURPOSE = "auth/SignIn";
export function signDocV2(chainId, signer, data, origin, purpose = SIGN_PURPOSE) {
  return {
    account_number: "0",
    chain_id: chainId,
    fee: { amount: [], gas: "0" },
    memo: "",
    msgs: [{ type: "sign/MsgSignData", value: { data, origin, purpose, signer } }],
    sequence: "0",
  };
}
// Earlier Adena: { signer, data } with the text in base64
export function signDoc(chainId, signer, data) {
  return {
    account_number: "0",
    chain_id: chainId,
    fee: { amount: [], gas: "0" },
    memo: "",
    msgs: [{ type: "sign/MsgSignData", value: { data: Buffer.from(data, "utf8").toString("base64"), signer } }],
    sequence: "0",
  };
}
const sortDeep = (v) => (Array.isArray(v) ? v.map(sortDeep) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])])) : v);
export const signBytes = (doc) => Buffer.from(JSON.stringify(sortDeep(doc)).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026"), "utf8");

function secpKey(pub) {
  // SPKI wrapper for an EC public key on secp256k1 (OpenSSL accepts compressed or uncompressed points)
  const head = Buffer.from(pub.length === 33 ? "3036301006072a8648ce3d020106052b8104000a032200" : "3056301006072a8648ce3d020106052b8104000a034200", "hex");
  return crypto.createPublicKey({ key: Buffer.concat([head, pub]), format: "der", type: "spki" });
}
function compress(pub) {
  if (pub.length === 33) return pub;
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("bad key");
  return Buffer.concat([Buffer.from([pub[64] & 1 ? 3 : 2]), pub.subarray(1, 33)]);
}

/**
 * proof: what adena.SignArbitrary returned in response.data: { signed, signature: { pubKey: { typeUrl, value }, signature } }
 * expect: { signer, chainId, data } that must all match.
 */
export function verifyAdenaProof(proof, expect) {
  try {
    const sig = proof?.signature;
    if (!sig || sig.pubKey?.typeUrl !== "/tm.PubKeySecp256k1") return false;
    const v = proof?.signed?.msgs?.[0]?.value || {};
    let want;
    if (v.origin !== undefined || v.purpose !== undefined) {
      // New format: the origin must be this site's own (when the caller knows it) and the purpose ours
      if (expect.origin && v.origin !== expect.origin) return false;
      if (typeof v.origin !== "string" || v.purpose !== SIGN_PURPOSE) return false;
      want = signDocV2(expect.chainId, expect.signer, expect.data, v.origin);
    } else {
      want = signDoc(expect.chainId, expect.signer, expect.data);
    }
    if (!signBytes(proof.signed).equals(signBytes(want))) return false;
    const pub = compress(Buffer.from(sig.pubKey.value, "base64"));
    if (addressOf(pub, expect.signer.slice(0, expect.signer.lastIndexOf("1"))) !== expect.signer) return false;
    const rs = Buffer.from(sig.signature, "base64");
    if (rs.length !== 64 || BigInt("0x" + rs.subarray(32).toString("hex")) > HALF_ORDER) return false;
    return crypto.verify("sha256", signBytes(want), { key: secpKey(pub), dsaEncoding: "ieee-p1363" }, rs);
  } catch {
    return false;
  }
}
