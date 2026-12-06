import test from "node:test";
import assert from "node:assert/strict";
import { verifyAdenaProof, addressOf } from "../server/adena.mjs";
import { testWallet } from "./wallet.mjs";

// Made with the official @adena-wallet/sdk (makeArbitrarySignDoc + getArbitrarySignBytes) and @cosmjs/crypto,
// and accepted by the SDK's own verifyArbitrarySignature. Our checker must agree with it.
const SDK = {"data":"Sign in to Skimlark <&> test","chainId":"onyx-1","signer":"g1qx3cnxumtx5epswr4vtetmd5l0cxx06mlhvdxy","proof":{"signed":{"chain_id":"onyx-1","account_number":"0","sequence":"0","fee":{"amount":[],"gas":"0"},"msgs":[{"type":"sign/MsgSignData","value":{"signer":"g1qx3cnxumtx5epswr4vtetmd5l0cxx06mlhvdxy","data":"U2lnbiBpbiB0byBTa2ltbGFyayA8Jj4gdGVzdA=="}}],"memo":""},"signature":{"pubKey":{"typeUrl":"/tm.PubKeySecp256k1","value":"A0VtyBnDza8Gqi4RYPTcRmRhuBDlRz8GGJxFSaviNART"},"signature":"PWo0FzyKEFolbzLHvXo8HRllF7FaZte/Gnr4j6x0EBk1lz35TBtfhnHRDG46k6MMJmCVTs51qGUBYVJ6UmBbPA=="}}};

test("accepts a proof produced by Adena's own SDK", () => {
  assert.equal(verifyAdenaProof(SDK.proof, { signer: SDK.signer, chainId: SDK.chainId, data: SDK.data }), true);
});

test("rejects wrong text, network, signer, key or signature", () => {
  const e = { signer: SDK.signer, chainId: SDK.chainId, data: SDK.data };
  assert.equal(verifyAdenaProof(SDK.proof, { ...e, data: SDK.data + "!" }), false);
  assert.equal(verifyAdenaProof(SDK.proof, { ...e, chainId: "gnoland-1" }), false);
  assert.equal(verifyAdenaProof(SDK.proof, { ...e, signer: testWallet("x").address }), false);
  const otherKey = structuredClone(SDK.proof);
  otherKey.signature.pubKey.value = Buffer.from("02" + "11".repeat(32), "hex").toString("base64");
  assert.equal(verifyAdenaProof(otherKey, e), false);
  const badSig = structuredClone(SDK.proof);
  badSig.signature.signature = Buffer.alloc(64, 1).toString("base64");
  assert.equal(verifyAdenaProof(badSig, e), false);
  assert.equal(verifyAdenaProof(null, e), false);
  assert.equal(verifyAdenaProof({ signed: {}, signature: {} }, e), false);
});

test("the test wallet signs exactly like Adena", () => {
  const w = testWallet("t");
  assert.match(w.address, /^g1[0-9a-z]{38}$/);
  assert.equal(verifyAdenaProof(w.signArbitrary("hello"), { signer: w.address, chainId: "dev", data: "hello" }), true);
  assert.equal(addressOf(Buffer.from(SDK.proof.signature.pubKey.value, "base64")), SDK.signer);
});
