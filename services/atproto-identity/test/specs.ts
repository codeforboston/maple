import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { generateKey } from "../src/keys.js"
import { parseSpec } from "../src/spec.js"

/** Spec fixtures shared by the test files: fresh keys, and a spec on disk. */

export const scratchSpec = (spec: unknown): URL => {
  const dir = mkdtempSync(join(tmpdir(), "identity-spec-"))
  const path = join(dir, "harness.json")
  writeFileSync(path, JSON.stringify(spec, null, 2) + "\n")
  return new URL(`file://${path}`)
}

export async function freshSpec(over: Record<string, unknown> = {}) {
  const recovery = await generateKey()
  const ops = await generateKey()
  const signing = await generateKey()
  const json = {
    did: "",
    handle: "maple.test",
    pdsEndpoint: "http://localhost:2583",
    plcUrl: "http://localhost:2582",
    rotationKeys: [recovery.didKey, ops.didKey],
    ...over
  }
  return {
    json,
    recovery,
    ops,
    signing,
    spec: parseSpec(json, "test")
  }
}
