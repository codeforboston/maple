import assert from "node:assert/strict"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import {
  deriveDidFromGenesisOp,
  isSignedOperationValid,
  validateIncomingOp
} from "@atcute/did-plc"
import {
  applyGenesis,
  assertSafeRotationKeys,
  SafetyError
} from "../src/apply.js"
import {
  generateKey,
  importPrivateKey,
  writePrivateKeyFile
} from "../src/keys.js"
import { genesisOperation } from "../src/plc.js"
import { readSpec } from "../src/spec.js"
import { freshSpec, scratchSpec } from "./specs.js"

/**
 * No network: everything here is op construction, signing and the safety rails.
 * The live-directory half is test/live, which runs the same code against a
 * real did-plc server and PDS.
 */

describe("genesisOperation", () => {
  it("produces an operation the library's own pre-submit validator accepts", async () => {
    const { spec, ops, signing } = await freshSpec()
    const key = await importPrivateKey(ops.privateKeyHex)
    const { op } = await genesisOperation(spec, key, signing.didKey)

    assert.doesNotThrow(() => validateIncomingOp(op))
    assert.equal(op.type, "plc_operation")
    assert.equal(op.prev, null)
  })

  it("signs with the ops key, and the signature verifies against its did:key", async () => {
    const { spec, ops, recovery, signing } = await freshSpec()
    const key = await importPrivateKey(ops.privateKeyHex)
    const { op } = await genesisOperation(spec, key, signing.didKey)

    assert.equal(await isSignedOperationValid([ops.didKey], op), ops.didKey)
    // The recovery key did not sign this one, so it must not validate as signer.
    assert.equal(await isSignedOperationValid([recovery.didKey], op), null)
  })

  it("derives the same did the library derives from the signed operation", async () => {
    const { spec, ops, signing } = await freshSpec()
    const key = await importPrivateKey(ops.privateKeyHex)
    const { did, op } = await genesisOperation(spec, key, signing.didKey)

    assert.equal(did, await deriveDidFromGenesisOp(op))
    assert.match(did, /^did:plc:[a-z2-7]{24}$/)
  })

  it("names the signing key it is given, which the spec does not own", async () => {
    const { spec, ops, signing } = await freshSpec()
    const key = await importPrivateKey(ops.privateKeyHex)
    const { op } = await genesisOperation(spec, key, signing.didKey)
    assert.deepEqual(op.verificationMethods, { atproto: signing.didKey })
  })

  it("mints a different identity every time, which is why genesis is guarded", async () => {
    const a = await freshSpec()
    const b = await freshSpec()
    const first = await genesisOperation(
      a.spec,
      await importPrivateKey(a.ops.privateKeyHex),
      a.signing.didKey
    )
    const second = await genesisOperation(
      b.spec,
      await importPrivateKey(b.ops.privateKeyHex),
      b.signing.didKey
    )
    assert.notEqual(first.did, second.did)
  })
})

describe("importPrivateKey", () => {
  it("round-trips the hex form the PDS and Secret Manager use", async () => {
    const generated = await generateKey()
    const key = await importPrivateKey(generated.privateKeyHex)
    assert.equal(await key.exportPublicKey("did"), generated.didKey)
  })

  it("accepts leading and trailing whitespace, as `gcloud ... access` emits", async () => {
    const generated = await generateKey()
    const key = await importPrivateKey(`\n  ${generated.privateKeyHex}  \n`)
    assert.equal(await key.exportPublicKey("did"), generated.didKey)
  })

  it("rejects material that is neither hex nor a multikey", async () => {
    await assert.rejects(
      () => importPrivateKey("not-a-key"),
      /neither a multikey/
    )
  })

  it("rejects a key of the wrong length rather than padding it", async () => {
    await assert.rejects(() => importPrivateKey("abcd"), /32 bytes/)
  })

  it("rejects empty material", async () => {
    await assert.rejects(() => importPrivateKey("   "), /empty/)
  })
})

describe("writePrivateKeyFile", () => {
  it("refuses to overwrite a key that is already there", () => {
    const path = join(mkdtempSync(join(tmpdir(), "identity-key-")), "key")
    writePrivateKeyFile(path, "aa")
    assert.throws(() => writePrivateKeyFile(path, "bb"), /EEXIST/)
    assert.equal(readFileSync(path, "utf8"), "aa\n")
  })
})

describe("assertSafeRotationKeys", () => {
  const recovery = "did:key:zQ3shokFTS3brHcDQrn82RUDfCZESWL1ZdCEJwekUDPQiYBme"
  const ops = "did:key:zQ3shqAP9hyxbtsQCUzsG5PN1JJTa3Z6zjSDA8UkeVeGkQvMY"
  const fresh = "did:key:zQ3shrCJWiSTbLYQNyd5CzXtRcvSHKGhs9LSXtV1BpsY6R2N7"

  it("allows rotating the ops key while the recovery key stays first", () => {
    assert.doesNotThrow(() =>
      assertSafeRotationKeys([recovery, ops], [recovery, fresh], false)
    )
  })

  it("refuses to empty the list, even with --i-mean-it", () => {
    assert.throws(
      () => assertSafeRotationKeys([recovery, ops], [], true),
      SafetyError
    )
  })

  it("refuses to drop the recovery key without --i-mean-it", () => {
    assert.throws(
      () => assertSafeRotationKeys([recovery, ops], [ops], false),
      /removes the FIRST rotation key/
    )
    assert.doesNotThrow(() =>
      assertSafeRotationKeys([recovery, ops], [ops], true)
    )
  })

  it("refuses to move the recovery key down without --i-mean-it", () => {
    // Still present, but outranked: it could no longer nullify the ops key.
    assert.throws(
      () => assertSafeRotationKeys([recovery, ops], [ops, recovery], false),
      /no longer first/
    )
    assert.doesNotThrow(() =>
      assertSafeRotationKeys([recovery, ops], [ops, recovery], true)
    )
  })

  it("refuses to replace every key at once without --i-mean-it", () => {
    // Nothing that currently holds a key could nullify the result.
    assert.throws(
      () => assertSafeRotationKeys([ops], [fresh], false),
      /replaces every existing/
    )
  })
})

describe("applyGenesis guards", () => {
  it("refuses when the spec already names a did", async () => {
    const { json, ops, signing } = await freshSpec({
      did: "did:plc:kf6ry3mhqpolvz2unqhnfk4l"
    })
    const path = scratchSpec(json)
    const key = await importPrivateKey(ops.privateKeyHex)
    await assert.rejects(
      () => applyGenesis(path, readSpec(path), key, signing.didKey),
      /Genesis mints a NEW identity/
    )
  })

  it("refuses a spec with no rotation keys", async () => {
    const { json, ops, signing } = await freshSpec({ rotationKeys: [] })
    const path = scratchSpec(json)
    const key = await importPrivateKey(ops.privateKeyHex)
    await assert.rejects(
      () => applyGenesis(path, readSpec(path), key, signing.didKey),
      /no rotationKeys/
    )
  })
})
