import assert from "node:assert/strict"
import { createServer, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { after, before, describe, it } from "node:test"
import { normalizeOp, PlcClientError, type Operation } from "@atcute/did-plc"
import { applyGenesis } from "../src/apply.js"
import { importPrivateKey } from "../src/keys.js"
import { readSpec } from "../src/spec.js"
import { freshSpec, scratchSpec } from "./specs.js"

/**
 * Genesis when the directory's reply never arrives, through the real
 * PlcClient, against a stub that answers the way did-method-plc does. The live
 * tier cannot drop a reply on demand; everything else it covers for real.
 */

/**
 * - drop-response: the directory accepts the genesis; its reply is lost.
 * - refuse-and-drop: it never gets the genesis; the reply is lost.
 * - refuse: it answers, with a 400, as for an operation it rejects.
 * - unreachable: every connection drops, lookups included.
 */
type Mode = "drop-response" | "refuse-and-drop" | "refuse" | "unreachable"

const known = new Map<string, Operation>()
let mode: Mode = "drop-response"
let lookups = 0
let plcUrl = ""

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json" })
  res.end(JSON.stringify(body))
}

const server = createServer((req, res) => {
  const parts = decodeURIComponent(req.url ?? "").split("/")
  const did = parts[1] ?? ""
  if (mode === "unreachable") return void res.socket?.destroy()
  if (req.method === "POST") {
    let body = ""
    req.on("data", c => (body += c))
    req.on("end", () => {
      if (mode === "refuse") {
        return json(res, 400, { message: "Invalid signature on op" })
      }
      if (mode === "drop-response") known.set(did, JSON.parse(body))
      res.socket?.destroy()
    })
    return
  }
  lookups++
  const op = known.get(did)
  // did-method-plc's wording for a DID it has no log for.
  if (op === undefined) {
    return json(res, 404, { message: `DID not registered: ${did}` })
  }
  const { rotationKeys, verificationMethods, alsoKnownAs, services } =
    normalizeOp(op)
  json(res, 200, {
    did,
    rotationKeys,
    verificationMethods,
    alsoKnownAs,
    services
  })
})

before(async () => {
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r))
  plcUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(() => server.close())

async function scratch() {
  const { json, ops, signing } = await freshSpec({ plcUrl })
  const path = scratchSpec(json)
  return {
    path,
    signing,
    key: await importPrivateKey(ops.privateKeyHex),
    spec: readSpec(path)
  }
}

describe("applyGenesis when the directory's reply is lost", () => {
  it("records the did the directory accepted, so a re-run does not mint another", async () => {
    mode = "drop-response"
    const { path, spec, key, signing } = await scratch()
    const minted = await applyGenesis(path, spec, key, signing.didKey)
    assert.equal(readSpec(path).did, minted.did)
    assert.equal(known.has(minted.did), true)
  })

  it("leaves the spec unminted, and names the did, when the directory does not have it", async () => {
    mode = "refuse-and-drop"
    const { path, spec, key, signing } = await scratch()
    await assert.rejects(
      () => applyGenesis(path, spec, key, signing.didKey),
      /did:plc:[a-z2-7]{24} got no reply, and \S+ does not have it/
    )
    assert.equal(readSpec(path).did, "")
  })

  it("passes a refusal straight through, without looking the did up", async () => {
    mode = "refuse"
    const before = lookups
    const { path, spec, key, signing } = await scratch()
    await assert.rejects(
      () => applyGenesis(path, spec, key, signing.didKey),
      (err: unknown) =>
        err instanceof PlcClientError &&
        err.status === 400 &&
        /Invalid signature/.test(err.message)
    )
    assert.equal(lookups, before)
    assert.equal(readSpec(path).did, "")
  })

  it("says it could not check, rather than that the did is absent, when the lookup fails too", async () => {
    mode = "unreachable"
    const { path, spec, key, signing } = await scratch()
    await assert.rejects(
      () => applyGenesis(path, spec, key, signing.didKey),
      /got no reply, and checking for it failed too/
    )
    assert.equal(readSpec(path).did, "")
  })
})
