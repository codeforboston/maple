import assert from "node:assert/strict"
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  statSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import {
  ensureSecret,
  generatePassword,
  readSecret,
  type SecretSource
} from "../src/secrets.js"

const scratch = (): Extract<SecretSource, { kind: "file" }> => ({
  kind: "file",
  path: join(mkdtempSync(join(tmpdir(), "identity-secrets-")), "password")
})

describe("ensureSecret", () => {
  it("generates and stores a value when there is none, readable by its owner only", async () => {
    const source = scratch()
    const { value, created } = await ensureSecret(source, () => "first")
    assert.equal(value, "first")
    assert.equal(created, true)
    assert.equal(readFileSync(source.path, "utf8"), "first\n")
    assert.equal(statSync(source.path).mode & 0o777, 0o600)
  })

  it("reuses what is stored instead of generating again", async () => {
    const source = scratch()
    await ensureSecret(source, () => "first")
    const again = await ensureSecret(source, () => {
      throw new Error("generated a second password over the first")
    })
    assert.deepEqual(again, { value: "first", created: false })
  })

  it("treats an empty file as nothing stored, and leaves it owner-only", async () => {
    const source = scratch()
    writeFileSync(source.path, "\n")
    chmodSync(source.path, 0o644)
    const { created } = await ensureSecret(source, () => "fresh")
    assert.equal(created, true)
    assert.equal(statSync(source.path).mode & 0o777, 0o600)
  })
})

describe("readSecret", () => {
  it("returns the stored value without its trailing newline", async () => {
    const source = scratch()
    writeFileSync(source.path, "s3cret\n")
    assert.equal(await readSecret(source), "s3cret")
  })

  it("refuses when nothing is stored", async () => {
    await assert.rejects(readSecret(scratch()), /ENOENT/)
    const empty = scratch()
    writeFileSync(empty.path, "\n")
    await assert.rejects(readSecret(empty), /holds nothing/)
  })
})

describe("generatePassword", () => {
  it("is 32 random bytes in base64url", () => {
    const a = generatePassword()
    assert.match(a, /^[A-Za-z0-9_-]{43}$/)
    assert.notEqual(a, generatePassword())
  })
})
