// A pretend Adena wallet for tests: a real secp256k1 key made from a label, signing exactly like adena.SignArbitrary.
import crypto from "node:crypto";
import { addressOf, signDoc, signBytes } from "../server/adena.mjs";

const N = BigInt("0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141");

export function testWallet(label, chainId = "dev") {
  const priv = crypto.createHash("sha256").update("wallet:" + label).digest();
  const ecdh = crypto.createECDH("secp256k1");
  ecdh.setPrivateKey(priv);
  const pub = ecdh.getPublicKey(null, "compressed");
  const address = addressOf(pub);
  const der = Buffer.concat([Buffer.from("302e0201010420", "hex"), priv, Buffer.from("a00706052b8104000a", "hex")]);
  const key = crypto.createPrivateKey({ key: der, format: "der", type: "sec1" });
  function signArbitrary(data, { as = address, chain = chainId } = {}) {
    const signed = signDoc(chain, as, data);
    const rs = crypto.sign("sha256", signBytes(signed), { key, dsaEncoding: "ieee-p1363" });
    let s = BigInt("0x" + rs.subarray(32).toString("hex"));
    if (s > N / 2n) s = N - s;   // low-S, like every Cosmos/Gno wallet
    const sig = Buffer.concat([rs.subarray(0, 32), Buffer.from(s.toString(16).padStart(64, "0"), "hex")]);
    return { signed, signature: { pubKey: { typeUrl: "/tm.PubKeySecp256k1", value: pub.toString("base64") }, signature: sig.toString("base64") } };
  }
  return { address, signArbitrary };
}
