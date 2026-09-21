import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { PlcState } from "@atcute/did-plc"
import { parseSpec, PDS_SERVICE_ID, PDS_SERVICE_TYPE } from "../src/spec.js"
import { isInterruptedActivate } from "../src/up.js"

const RECOVERY = "did:key:zQ3shbPqbZ7v8WdAA1Rge5hD7XQd7TJJaeoUKj1t3jg7y2kPK"
const OPS = "did:key:zQ3shqAP9hyxbtsQCUzsG5PN1JJTa3Z6zjSDA8UkeVeGkQvMY"
const PDS = "did:key:zQ3shrCJWiSTbLYQNyd5CzXtRcvSHKGhs9LSXtV1BpsY6R2N7"
const DID = "did:plc:kf6ry3mhqpolvz2unqhnfk4l"

const spec = parseSpec(
  {
    did: DID,
    handle: "maple.test",
    pdsEndpoint: "http://localhost:2593",
    plcUrl: "http://localhost:2592",
    rotationKeys: [RECOVERY, OPS]
  },
  "test"
)

const live = (rotationKeys: string[], endpoint = spec.pdsEndpoint): PlcState =>
  ({
    did: DID,
    rotationKeys,
    verificationMethods: {},
    alsoKnownAs: ["at://maple.test"],
    services: {
      [PDS_SERVICE_ID]: { type: PDS_SERVICE_TYPE, endpoint }
    }
  } as PlcState)

describe("isInterruptedActivate", () => {
  it("recognises the spec plus the borrowed PDS key", () => {
    assert.equal(
      isInterruptedActivate(live([RECOVERY, OPS, PDS]), spec, [PDS]),
      true
    )
  })

  it("is false for a document that matches the spec", () => {
    assert.equal(
      isInterruptedActivate(live([RECOVERY, OPS]), spec, [PDS]),
      false
    )
  })

  it("is false when nothing is borrowed", () => {
    assert.equal(isInterruptedActivate(live([RECOVERY, OPS]), spec, []), false)
  })

  it("is false when anything else differs too", () => {
    assert.equal(
      isInterruptedActivate(
        live([RECOVERY, OPS, PDS], "https://elsewhere.test"),
        spec,
        [PDS]
      ),
      false
    )
  })

  it("is false when the borrowed key sits anywhere but last", () => {
    assert.equal(
      isInterruptedActivate(live([PDS, RECOVERY, OPS]), spec, [PDS]),
      false
    )
  })
})
