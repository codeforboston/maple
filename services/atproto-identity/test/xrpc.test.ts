import assert from "node:assert/strict"
import { createServer, type IncomingMessage } from "node:http"
import type { AddressInfo } from "node:net"
import { after, before, describe, it } from "node:test"
import { createInviteCode, describeServer, hasRepo } from "../src/xrpc.js"

// A stand-in PDS for the calls `up` makes before it has a session. What the
// real PDS does with them is the live test's job; this pins what we send and
// how we read the answer.
const seen: { authorization?: string; body: string }[] = []
let inviteRequired = true
const server = createServer((req: IncomingMessage, res) => {
  let body = ""
  req.on("data", chunk => (body += chunk))
  req.on("end", () => {
    seen.push({ authorization: req.headers.authorization, body })
    res.setHeader("content-type", "application/json")
    if (req.url?.startsWith("/xrpc/com.atproto.server.describeServer")) {
      res.end(
        JSON.stringify({
          did: "did:web:pds.test",
          ...(inviteRequired ? { inviteCodeRequired: true } : {})
        })
      )
    } else if (
      req.url?.startsWith("/xrpc/com.atproto.server.createInviteCode")
    ) {
      res.end(JSON.stringify({ code: "pds-test-abcde-fghij" }))
    } else if (req.url?.includes("did=did%3Aplc%3Ahosted")) {
      res.end(JSON.stringify({ did: "did:plc:hosted", active: false }))
    } else if (req.url?.startsWith("/xrpc/com.atproto.sync.getRepoStatus")) {
      res.statusCode = 400
      res.end(JSON.stringify({ error: "RepoNotFound", message: "not here" }))
    } else {
      res.statusCode = 404
      res.end("{}")
    }
  })
})
let pdsUrl = ""

before(async () => {
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve))
  pdsUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(() => server.close())

describe("describeServer", () => {
  it("reports an invite-only PDS", async () => {
    inviteRequired = true
    assert.deepEqual(await describeServer(pdsUrl), {
      did: "did:web:pds.test",
      inviteCodeRequired: true
    })
  })

  it("reads an absent flag as open signup", async () => {
    inviteRequired = false
    assert.equal((await describeServer(pdsUrl)).inviteCodeRequired, false)
  })
})

describe("createInviteCode", () => {
  it("asks for a single-use code as the admin user", async () => {
    seen.length = 0
    const code = await createInviteCode({ pdsUrl, adminPassword: "hunter2" })
    assert.equal(code, "pds-test-abcde-fghij")
    const [call] = seen
    assert.equal(
      call?.authorization,
      `Basic ${Buffer.from("admin:hunter2").toString("base64")}`
    )
    assert.deepEqual(JSON.parse(call?.body ?? ""), { useCount: 1 })
  })
})

describe("hasRepo", () => {
  it("is true for a hosted repo, active or not", async () => {
    assert.equal(await hasRepo(pdsUrl, "did:plc:hosted"), true)
  })

  it("reads RepoNotFound as no account", async () => {
    assert.equal(await hasRepo(pdsUrl, "did:plc:elsewhere"), false)
  })

  it("throws on any other failure", async () => {
    await assert.rejects(
      hasRepo("http://127.0.0.1:1", "did:plc:hosted"),
      /fetch failed|ECONNREFUSED/
    )
  })
})
